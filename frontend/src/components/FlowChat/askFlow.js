import { call, frappeRequest } from 'frappe-ui'
import { reactive, ref } from 'vue'
import { openFlowSession } from '@/utils/brief'
import { isChatListStale, withTitle } from '@/utils/chat'
import { hasFlowLauncher } from '@/utils/flowLauncher'
import { foldFlowEvent, keepEarlierTurn } from './flowEvents'

const SUBSCRIBE_TIMEOUT = 15_000
const POLL_INTERVAL = 4_000
const REPLY_POLLS = 3
const RECORD_ROUTES = {
  Lead: ['CRM Lead', 'leadId'],
  Deal: ['CRM Deal', 'dealId'],
  Contact: ['Contact', 'contactId'],
  Organization: ['CRM Organization', 'organizationId'],
}

export const canAskFlow = ref(false)

// First-run setup's chat: it fills setup pieces, so it never reopens from Home's history
export const SETUP_AGENT = 'crm/setup'

// The newest chats, for the sidebar. The card and the Chat page keep them current.
export const recentChats = ref([])

const EMPTY_CHAT = {
  session: null,
  earlier: [],
  question: '',
  answer: '',
  status: 'idle', // idle | loading | working | answered | needs_you | error
  label: '',
  error: '',
  // why the turn failed: request (a call threw) or run_error's kind
  errorKind: '',
  seconds: 0,
  startedAt: 0,
  replies: [],
  multiSelect: false,
  rating: null,
  approval: null, // { seq, calls, answers } while a run waits on the user
  savedPageScript: null, // { doctype, callId, rowName } of a page script this turn saved
  context: null,
  useContext: true,
}

// Flow's realtime socket, and the chats it feeds
let socket = null
const liveChats = new Set()

export function setAskFlowSocket(next) {
  if (socket === next || !next) return
  socket = next
  next.on('flow:event', (event) => {
    for (const chat of liveChats) chat.onLiveEvent(event)
  })
  next.on('flow:resync', (notice) => {
    for (const chat of liveChats) chat.onResync(notice)
  })
  next.on('connect', () => {
    for (const chat of liveChats) chat.refollow()
  })
}

export async function loadAskFlowAvailability() {
  if (canAskFlow.value || !hasFlowLauncher()) return
  const enabled = frappeRequest({
    url: 'frappe.flow.api.is_enabled',
    method: 'GET',
  })
  canAskFlow.value = Boolean(await enabled.catch(() => false))
}

/** The record the current page shows, for Flow to read first. */
export function recordContext(route, pageTitle = '') {
  const [doctype, param] = RECORD_ROUTES[route?.name] || []
  const name = doctype && route.params?.[param]
  if (!name) return null
  const title = pageTitle.trim()
  return { doctype, name, title: title && title !== name ? title : '' }
}

export function messageWithContext(question, context) {
  if (!context) return question
  const title = context.title ? ` (${context.title})` : ''
  return `Context: I am looking at ${context.doctype} ${context.name}${title}, doctype "${context.doctype}".\n\n${question}`
}

/** The user's Flow chats, newest first, as Flow's own history lists them, without setup's. */
export async function listChats(query = '') {
  const chats = await call('frappe.flow.api.list_sessions', {
    query,
    limit: 20,
  })
  return chats.filter((chat) => chat.agent !== SETUP_AGENT)
}

export async function loadRecentChats() {
  recentChats.value = await listChats().catch(() => recentChats.value)
}

/** A chat's page knows its title before Flow's list does. */
export function noteChatTitle(session, title) {
  if (isChatListStale(recentChats.value, session)) return loadRecentChats()
  recentChats.value = withTitle(recentChats.value, session, title)
}

/**
 * One Flow chat: its `state` (the latest turn, and the answered turns before it) and
 * what the user does in it. Home and the command palette share one; a screen with its
 * own chat, such as the Page scripts editor, makes another and disposes it. `onRow`
 * sees each row of Flow's log, for a screen that reads the tool calls. `startChat`
 * starts a session with the first message and returns `{ session }`.
 */
export function createFlowChat({
  onRow = null,
  startChat = startHomeChat,
} = {}) {
  const state = reactive({ open: false, ...structuredClone(EMPTY_CHAT) })
  const stream = {
    session: null,
    cursor: 0,
    partial: '',
    echo: null,
    poll: null,
    // reads left after a run ends: Flow suggests replies a second or two later
    tail: 0,
    // calls waiting for approval, by id, to read their results
    waiting: {},
  }

  /** Clears the chat, for a new question. */
  function newChat() {
    unfollow()
    Object.assign(state, structuredClone(EMPTY_CHAT))
  }

  /** Opens one of the user's earlier chats, from Flow's log. */
  async function openChat(session) {
    if (session === state.session) return
    newChat()
    Object.assign(state, { session, status: 'loading' })
    await follow(session)
    if (state.session !== session) return
    if (state.status === 'loading') state.status = 'idle'
    // a run still going there goes on here
    if (state.status === 'working') startPolling()
  }

  /**
   * Starts a new chat, or continues the shown one when `followUp` is set. `message`
   * is what Flow gets when it is more than the question the chat shows.
   */
  async function ask(
    question,
    { context = null, followUp = false, message } = {},
  ) {
    const text = question.trim()
    if (!text || state.status === 'working') return
    if (!followUp) resetChat(context)
    startTurn(text)
    const sent =
      message ||
      messageWithContext(text, state.useContext ? state.context : null)
    try {
      if (followUp && state.session) {
        await call('frappe.flow.api.run', {
          session: state.session,
          message: sent,
        })
      } else {
        const result = await startChat(sent)
        state.session = result.session
        await follow(result.session)
      }
      startPolling()
    } catch (error) {
      fail(error?.messages?.[0] || error?.message || __('Could not reach Flow'))
    }
  }

  function retry() {
    const question = state.question
    // the failed turn is not kept among the earlier ones
    Object.assign(state, { status: 'idle', answer: '' })
    return ask(question, { followUp: Boolean(state.session) })
  }

  /** Answers one call of the waiting batch; the batch goes once all are answered. */
  async function answerApproval(callId, answer) {
    const approval = state.approval
    if (!approval || !recordApprovalAnswer(approval, callId, answer)) return
    await sendApproval(approval)
  }

  function approveAll() {
    const approval = state.approval
    if (!approval) return
    fillApprovalAnswers(approval, 'Approve')
    return sendApproval(approval)
  }

  /** Closes the waiting batch with no model turn: Flow answers each call "cancelled". */
  async function cancelApproval() {
    const approval = state.approval
    if (!approval) return
    // closed at once, so a message typed meanwhile starts a run instead of answering the batch
    Object.assign(state, { status: 'answered', label: '', approval: null })
    try {
      await call('frappe.flow.api.cancel_pending', { session: state.session })
    } catch (error) {
      // the batch reopens, unless a new turn started meanwhile
      if (state.status === 'answered' && !state.approval)
        Object.assign(state, { status: 'needs_you', approval })
      throw error
    }
  }

  async function sendApproval(approval) {
    Object.assign(state, { status: 'working', label: __('Working') })
    try {
      await call('frappe.flow.api.resume', {
        session: state.session,
        answers: { ...approval.answers },
        approval_seq: approval.seq,
      })
      startPolling()
    } catch (error) {
      // the batch reopens, as Flow's panel does after a failed resume
      approval.answers = {}
      Object.assign(state, { status: 'needs_you', label: '' })
      throw error
    }
  }

  /** Rates the chat's latest run as Flow's own thumbs do; "None" clears the rating. */
  async function rate(rating, comment = '') {
    const { runs = [] } = await call('frappe.flow.api.session', {
      session: state.session,
    })
    const run = runs.at(-1)
    if (!run) return
    const result = await call('frappe.flow.api.submit_feedback', {
      run_name: run.name,
      rating,
      comment,
    })
    state.rating = result.rating || null
    return result
  }

  async function stop() {
    if (state.status !== 'working' || !state.session) return
    await call('frappe.flow.api.abort', { session: state.session }).catch(
      () => {},
    )
  }

  /** Hands the chat to Flow's panel, where approvals and tool screens are drawn. */
  function openInFlow() {
    if (!state.session) return false
    openFlowSession(state.session)
    return true
  }

  /** Stops following the chat; a run still going is stopped. */
  function dispose() {
    stop()
    unfollow()
    liveChats.delete(feed)
  }

  function resetChat(context) {
    newChat()
    state.context = context
  }

  function startTurn(question) {
    keepEarlierTurn(state)
    Object.assign(state, {
      question,
      answer: '',
      status: 'working',
      label: __('Working'),
      error: '',
      errorKind: '',
      seconds: 0,
      replies: [],
      rating: null,
      savedPageScript: null,
    })
    stream.partial = ''
    stream.echo = question
  }

  function fail(message) {
    Object.assign(state, {
      status: 'error',
      error: message,
      errorKind: 'request',
      label: '',
    })
  }

  async function follow(session) {
    stream.session = session
    stream.subscribed = await subscribe(session)
    if (stream.session !== session) return
    await fetchEntries()
  }

  function unfollow() {
    if (stream.session) socket?.emit('flow:unsubscribe', stream.session)
    clearInterval(stream.poll)
    Object.assign(stream, {
      session: null,
      cursor: 0,
      echo: null,
      poll: null,
      subscribed: false,
      waiting: {},
    })
  }

  function subscribe(session) {
    if (!socket?.connected) return Promise.resolve(false)
    return new Promise((resolve) => {
      const timer = setTimeout(() => resolve(false), SUBSCRIBE_TIMEOUT)
      socket.emit('flow:subscribe', session, (ack) => {
        clearTimeout(timer)
        resolve(ack?.subscribed === true)
      })
    })
  }

  // Without realtime (Vite's dev port, a refused subscribe) the log is read on a
  // timer while a run goes, and a little after, for the replies Flow suggests.
  function startPolling() {
    if (stream.subscribed || !stream.session) return
    clearInterval(stream.poll)
    stream.tail = REPLY_POLLS
    stream.poll = setInterval(() => {
      if (state.status === 'working') return fetchEntries()
      if (state.status !== 'answered' || state.replies.length || !stream.tail)
        return clearInterval(stream.poll)
      stream.tail--
      fetchEntries()
    }, POLL_INTERVAL)
  }

  async function fetchEntries() {
    const session = stream.session
    if (!session) return
    const data = await call('frappe.flow.api.entries', {
      session,
      since: stream.cursor,
      // a chat opened from history reads only its current branch
      path: stream.cursor ? 'all' : 'active',
    }).catch(() => null)
    if (!data || stream.session !== session) return
    for (const row of data.entries || []) applyDurable(row)
  }

  function onLiveEvent(event) {
    if (event?.session_id !== stream.session) return
    if (typeof event.seq !== 'number')
      return foldFlowEvent(state, stream, event)
    if (event.seq <= stream.cursor) return
    if (event.seq > stream.cursor + 1) return fetchEntries()
    applyDurable(event)
  }

  function applyDurable(row) {
    if (typeof row.seq !== 'number' || row.seq <= stream.cursor) return
    stream.cursor = row.seq
    foldFlowEvent(state, stream, row)
    onRow?.(row)
  }

  const feed = {
    onLiveEvent,
    onResync: (notice) => notice?.session === stream.session && fetchEntries(),
    refollow: () => stream.session && follow(stream.session),
  }
  liveChats.add(feed)

  return {
    state,
    ask,
    retry,
    newChat,
    openChat,
    answerApproval,
    cancelApproval,
    approveAll,
    rate,
    stop,
    openInFlow,
    dispose,
  }
}

// Home's chats run on Flow's own assistant, and show in the sidebar.
async function startHomeChat(message) {
  const result = await call('crm.api.home.ui.ask_flow', { message })
  loadRecentChats()
  return result
}

/**
 * Puts one answer ("Approve", "Deny" or what to change) on a waiting batch, as Flow's
 * panel does: a deny stops the run, so it denies the calls still undecided. True once
 * every call has an answer and the batch can go to Flow.
 */
function recordApprovalAnswer(approval, callId, answer) {
  approval.answers[callId] = answer
  if (answer === 'Deny') fillApprovalAnswers(approval, 'Deny')
  return approval.calls.every((call) => call.id in approval.answers)
}

function fillApprovalAnswers(approval, answer) {
  for (const call of approval.calls)
    if (!(call.id in approval.answers)) approval.answers[call.id] = answer
}

// The one chat Home and the command palette share.
const sharedChat = createFlowChat()
export const askFlow = sharedChat.state
export const {
  ask,
  retry,
  newChat,
  openChat,
  answerApproval,
  approveAll,
  rate,
  stop,
  openInFlow,
} = sharedChat

export function showAskFlow() {
  askFlow.open = true
}

export function hideAskFlow() {
  askFlow.open = false
}
