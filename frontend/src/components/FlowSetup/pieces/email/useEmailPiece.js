import { useCrmOnboarding } from '@/composables/onboarding'
import {
  useEmailAccounts,
  useOneClick,
} from '@framework/ui/components/EmailAccounts'
import {
  errorText,
  isConnectedResult,
  oauthHelpLink,
  oauthMessage,
} from '@framework/ui/components/EmailAccounts/services'
import { useTelemetry } from '@framework/ui/telemetry'
import { call, frappeRequest, toast } from 'frappe-ui'
import { computed, inject, onBeforeUnmount, reactive, watch } from 'vue'
import {
  CANDIDATE_LIMIT,
  POLL_EVERY,
  POLL_FOR,
  SIGN_IN_SERVICES,
  findSignedInAccount,
  getChangeLine,
  getGmailKind,
  getDoneLine,
  getInboxAccount,
  getOneClickButtons,
  getPickedSenders,
  getPreviewLeads,
  mergePreviewLeads,
  pickAll,
} from './emailPiece'

const ACCOUNT_FIELDS = [
  'name',
  'email_id',
  'service',
  'enable_incoming',
  'enable_outgoing',
  'create_lead_from_incoming_email',
]

// the backend's label for Google's one-click service
const GMAIL = { service: 'GMail', formService: 'GMail', provider: 'Gmail' }

/*
 * The Email piece's state: connect an inbox (one-click sign-in, or CRM's own
 * form), read who wrote to it, then add the picked senders as leads. Stages:
 * loading, connect, gmail, form, reading, pick.
 */
export function useEmailPiece() {
  const setup = inject('flowSetup')
  const { state, setupPreview } = setup
  // reads a sign-in's result off the URL as it is made, so it is made once, at mount
  const controller = useEmailAccounts('')
  const oneClick = useOneClick()
  const { capture } = useTelemetry()
  const { completeStep } = useCrmOnboarding()

  const piece = reactive({
    stage: 'loading',
    account: null,
    // the account was already on the site when the piece opened
    existing: false,
    // the account was connected in this piece, so even a Change waits for its mail and ticks all
    fresh: false,
    candidates: [],
    picked: {},
    autoLead: true,
    connecting: '',
    signInFailure: null,
    error: '',
    retry: null,
    formService: '',
    formNote: '',
    formEmail: '',
    // the Gmail address step: { email, wrongMailbox }
    gmail: null,
    saving: false,
  })
  const isChange = computed(() => Boolean(state.open?.change))
  const isBusy = computed(() => piece.saving || state.busy)
  // a Change that reviews the saved inbox, not one connected here
  const isReview = computed(() => isChange.value && !piece.fresh)
  const oneClickButtons = computed(() => getOneClickButtons(oneClick.data))
  const picks = computed(() => getPickedSenders(piece.candidates, piece.picked))

  watch(picks, () =>
    showInPreview(getPreviewLeads(piece.candidates, piece.picked)),
  )

  // a newer read, or the piece closing, ends the one before
  let run = 0
  onBeforeUnmount(() => run++)

  async function start() {
    const signIn = controller.signIn
    if (signIn && isConnectedResult(signIn.result)) return takeSignIn(signIn)
    if (signIn && signIn.result !== 'reconnected') return takeFailure(signIn)
    const account = getInboxAccount((await getStatus()).email_accounts)
    if (account) return openAccount(account, { existing: true })
    openConnect()
  }

  // the cached status can predate an inbox connected since
  async function getStatus() {
    if (!setup.status.fetched) await setup.status.promise?.catch(() => {})
    return setup.status.data ?? {}
  }

  /* One-click sign-in where the site offers it, else CRM's own form. */
  async function openConnect() {
    run++
    piece.account = null
    piece.candidates = []
    if (oneClick.loading) await oneClick.promise?.catch(() => {})
    piece.stage = oneClickButtons.value.length ? 'connect' : 'form'
  }

  function openForm(service = '', note = '', address = '') {
    Object.assign(piece, {
      formService: service,
      formNote: note,
      formEmail: address,
    })
    piece.stage = 'form'
  }

  /* Gmail asks for the address first, as the kit does. */
  function openGmail(address = '', wrongMailbox = false) {
    piece.gmail = { email: address, wrongMailbox }
    piece.error = ''
    piece.signInFailure = null
    piece.stage = 'gmail'
  }

  /* A personal Gmail address gets an app password in CRM's form; any other signs in for that address. */
  function continueWithGmail(address) {
    const kind = getGmailKind(address)
    if (kind === 'personal') return openForm('GMail', '', address.trim())
    if (kind) return signInWith(GMAIL, address.trim())
  }

  /* Leaves the page for the provider; the setup page reopens this piece on the way back. */
  async function signInWith(button, address = '') {
    if (button.service === 'GMail' && !address) return openGmail()
    piece.connecting = button.service
    piece.error = ''
    piece.signInFailure = null
    try {
      if (await controller.connect(button.service, address)) return
      openForm(
        button.formService,
        __("{0} sign-in isn't available right now", [button.provider]),
        address,
      )
    } catch (error) {
      piece.error =
        errorText(error) || __("Couldn't connect. Please try again.")
    }
    piece.connecting = ''
  }

  /*
   * Not through the kit's controller.load(): its list would also make the
   * mailbox the default, racing finish_email_setup's save of the same account.
   */
  async function takeSignIn(signIn) {
    piece.stage = 'reading'
    let account = null
    try {
      account = findSignedInAccount(await getNewestAccounts(), signIn.mailbox)
    } catch (error) {
      piece.error = errorText(error)
    }
    if (!account) {
      piece.error ||= __(
        "Couldn't find the mailbox you signed in to. Please try again.",
      )
      return openConnect()
    }
    if (signIn.started) recordCreated(account.service, account)
    connected(account)
  }

  function getNewestAccounts() {
    return frappeRequest({
      url: 'frappe.client.get_list',
      method: 'GET',
      params: {
        doctype: 'Email Account',
        fields: JSON.stringify(ACCOUNT_FIELDS),
        order_by: 'creation desc',
        limit_page_length: 20,
      },
    })
  }

  /* Google's wrong mailbox reopens the address step, as the kit does; the rest show above the buttons. */
  function takeFailure(signIn) {
    captureFailure(signIn)
    const { result, provider, mailbox, started } = signIn
    if (
      result === 'wrong_mailbox' &&
      provider === 'google' &&
      mailbox &&
      started
    )
      return openGmail(mailbox, true)
    piece.signInFailure = {
      message: oauthMessage(result, provider),
      helpLink: oauthHelpLink(result, provider),
      cancelled: result === 'cancelled',
    }
    return openConnect()
  }

  function captureFailure(signIn) {
    capture('setup_email_failed', {
      provider: SIGN_IN_SERVICES[signIn.provider] || '',
      stage: 'sign_in_return',
      reason: signIn.result.slice(0, 64),
    })
  }

  /* CRM's form made the account: the same onboarding and telemetry as guided Setup. */
  function formCreated(service, account) {
    recordCreated(service, account)
    connected(account)
  }

  function recordCreated(service, account) {
    completeStep('connect_your_email')
    capture('email_account_created', {
      provider: service || 'Custom',
      receive_only: Boolean(account && !account.enable_outgoing),
    })
  }

  function connected(account) {
    setup.say('ok', __('Connected {0}', [account.email_id]))
    openAccount(account, { fresh: true })
  }

  /*
   * `fresh`: connected just now, so it becomes the default with new senders
   * kept out of leads until Add. `piece.account` is set once that save is
   * done, so Don't wait cannot save the same account alongside it.
   */
  async function openAccount(
    account,
    { fresh = false, existing = false } = {},
  ) {
    const mine = ++run
    Object.assign(piece, {
      account: null,
      existing,
      fresh,
      error: '',
      retry: null,
    })
    piece.stage = 'reading'
    if (isReview.value)
      piece.autoLead = Boolean(account.create_lead_from_incoming_email)
    try {
      const ready = fresh ? await finishEmailSetup(account.name) : account
      if (mine !== run) return
      piece.account = ready
      const rows = await readCandidates(mine)
      if (mine === run) showCandidates(rows)
    } catch (error) {
      if (mine !== run) return
      piece.error = errorText(error) || __("Couldn't read your inbox.")
      piece.retry = () => openAccount(account, { fresh, existing })
    }
  }

  function finishEmailSetup(name) {
    return call('crm.api.setup.channels.finish_email_setup', {
      email_account: name,
    })
  }

  /* A new inbox fills as mail syncs: pull once, then ask again for a while. Reviewing a saved one reads once. */
  async function readCandidates(mine) {
    const startedAt = Date.now()
    let rows = await getCandidates()
    if (rows.length || isReview.value || mine !== run) return rows
    pullOnce()
    while (!rows.length && Date.now() - startedAt < POLL_FOR) {
      await new Promise((resolve) => setTimeout(resolve, POLL_EVERY))
      if (mine !== run) return []
      rows = await getCandidates()
    }
    return rows
  }

  function getCandidates() {
    return frappeRequest({
      url: 'crm.api.setup.channels.get_lead_candidates',
      method: 'GET',
      params: { email_account: piece.account.name, limit: CANDIDATE_LIMIT },
    })
  }

  // pulling runs in the request, so the reads go on while it does
  function pullOnce() {
    controller
      .pull(piece.account.name)
      .catch((error) => console.error('Could not pull emails', error))
  }

  /* The inbox is still syncing: go on with no senders; new senders still become leads. */
  function stopWaiting() {
    run++
    showCandidates([])
  }

  /* All ticked the first time, as the prototype has it; none when reviewing a saved inbox. */
  function showCandidates(rows) {
    piece.candidates = rows
    piece.picked = pickAll(rows, !isReview.value)
    piece.stage = 'pick'
  }

  /* Add, Skip for now (no senders), Continue and a Change's Save all end here. */
  async function save(senders) {
    if (isBusy.value) return
    piece.saving = true
    try {
      const result = await call(
        'crm.api.setup.channels.create_leads_from_senders',
        {
          email_account: piece.account.name,
          senders,
          create_lead_from_incoming_email: piece.autoLead,
        },
      )
      if (!senders.length) showInPreview([])
      const count = result.leads.length
      await setup.finishPiece('email', {
        line: getLine(count),
        applying: count ? __('Adding your leads') : undefined,
      })
    } catch (error) {
      toast.error(errorText(error) || __('Could not save. Try again.'))
    } finally {
      piece.saving = false
    }
  }

  function getLine(count) {
    return isChange.value
      ? getChangeLine(piece.account.email_id, count, piece.autoLead)
      : getDoneLine(count, piece.autoLead)
  }

  function skip() {
    showInPreview([])
    setup.skipPiece('email', __('Email skipped for now'))
  }

  function keepAsItWas() {
    showInPreview([])
    setup.cancelChange()
  }

  function showInPreview(mine) {
    setupPreview.leads = mergePreviewLeads(setupPreview.leads, mine)
  }

  return {
    stopWaiting,
    piece,
    picks,
    isChange,
    isBusy,
    oneClickButtons,
    start,
    openConnect,
    openForm,
    signInWith,
    continueWithGmail,
    formCreated,
    save,
    skip,
    keepAsItWas,
  }
}
