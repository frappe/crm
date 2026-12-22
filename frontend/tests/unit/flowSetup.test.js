import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { effectScope, nextTick, reactive, ref } from 'vue'

// set_step echoes the stored statuses back, as the server does
let stored = {}
const call = vi.fn((method, args) => {
  if (method === 'crm.api.setup.set_step') {
    stored = { ...stored, [args.step]: args.status }
    return Promise.resolve({ setup_steps: stored })
  }
  return Promise.resolve({ setup_steps: stored })
})
const status = reactive({
  data: null,
  reload: vi.fn(),
  setData: (update) => (status.data = update(status.data)),
})

const toast = vi.hoisted(() => ({ error: vi.fn() }))
vi.mock('frappe-ui', () => ({
  call: (...args) => call(...args),
  createResource: () => status,
  getCachedResource: () => status,
  toast,
}))

vi.mock('@/composables/homeWidget', () => ({ refreshHome: vi.fn() }))

const { APPLY_TIMES, createFlowSetup, getGuidedStep, reopenWelcome } =
  await import('@/components/FlowSetup/flowSetup')
const { getNextPieceKey, getPiece, getSection } = await import(
  '@/components/FlowSetup/steps'
)
const { rememberLinkLater } = await import(
  '@/components/FlowSetup/pieces/form/savedForm'
)

// each test's watchers live in its own scope, stopped after it
let scope
// the sample data question is answered, unless a test gives its own answer or asks for none
function start(data = { setup_mode: null, setup_steps: {} }, options = {}) {
  const { askSamples, ...setupOptions } = options
  if (!askSamples && !('sample_data' in data.setup_steps))
    data = {
      ...data,
      setup_steps: { sample_data: 'skipped', ...data.setup_steps },
    }
  // a test that starts twice (a reload) stops the first, so it cannot answer the shared status
  scope?.stop()
  stored = { ...data.setup_steps }
  status.data = data
  const onGuided = vi.fn()
  const onWelcome = vi.fn()
  scope = effectScope()
  const setup = scope.run(() =>
    createFlowSetup({ onGuided, onWelcome, ...setupOptions }),
  )
  return { setup, onGuided, onWelcome }
}

// the result lines said in this run: the sample data answer the tests start with is left out
const okLines = (setup) =>
  setup.state.messages
    .filter((m) => m.kind === 'ok' && m.text && m.section !== 'sample_data')
    .map((m) => m.text)
const flowLines = (setup) =>
  setup.state.messages.filter((m) => m.kind === 'flow').map((m) => m.text)

beforeEach(() => {
  call.mockClear()
  status.reload.mockClear()
  window.needs_password_setup = false
  localStorage.clear()
})
afterEach(() => {
  scope?.stop()
  delete window.crm_setup_pending
})

describe('Flow setup steps', () => {
  it('opens the first piece with no status, Ready when all have one', () => {
    expect(getNextPieceKey({})).toBe('sample_data')
    expect(getNextPieceKey({ sample_data: 'none' })).toBe('website')
    expect(
      getNextPieceKey({
        sample_data: 'none',
        website: 'done',
        channels: 'done',
      }),
    ).toBe('email')
    const all = Object.fromEntries(
      [
        'sample_data',
        'website',
        'channels',
        'email',
        'form',
        'import',
        'team',
        'owners',
      ].map((key) => [key, 'skipped']),
    )
    expect(getNextPieceKey(all)).toBe('ready')
  })

  it('shows the welcome on a new setup and resumes a started one', () => {
    expect(start().setup.state.phase).toBe('welcome')

    const { setup } = start({
      setup_mode: 'flow',
      setup_steps: { website: 'done', describe: 'skipped' },
    })
    expect(setup.state.phase).toBe('chat')
    expect(setup.state.open.key).toBe('channels')
    expect(setup.isDone('website')).toBe(true)
  })

  it('moves on when the fresh status differs from the cached one', async () => {
    const { setup, onGuided } = start()
    expect(setup.state.phase).toBe('welcome')
    status.data = { setup_mode: 'guided', setup_steps: {} }
    await nextTick()
    expect(onGuided).toHaveBeenCalledWith('connect_email')
  })

  it('sends a guided setup back to guided Setup at its next step', () => {
    const { onGuided } = start({
      setup_mode: 'guided',
      setup_steps: { website: 'done', email: 'done' },
    })
    expect(onGuided).toHaveBeenCalledWith('bring_leads')
  })

  it('opens the picked branches after Channels, then the team', async () => {
    const { setup } = start()
    await setup.startWithFlow()
    expect(call).toHaveBeenCalledWith('crm.api.setup.start_setup', {
      setup_mode: 'flow',
    })
    await setup.finishPiece('website', { line: 'Saved' })
    // a fresh run asks how they sell first: Step by step goes on to Channels
    expect(setup.state.open.key).toBe('describe')
    await setup.skipPiece('describe', 'Step by step')
    await setup.finishPiece('channels', {
      steps: { email: 'skipped' },
      queue: ['form', 'import'],
    })
    expect(setup.state.open.key).toBe('form')
    expect(setup.isDone('leads')).toBe(false)
    await setup.skipPiece('form', 'Skip the form')
    expect(setup.state.open.key).toBe('import')
    await setup.finishPiece('import')
    expect(setup.state.open.key).toBe('team')
    expect(setup.isDone('leads')).toBe(true)
  })

  it("opens a piece with an offer after a piece's line, then carries on", async () => {
    const { setup } = start({
      setup_mode: 'flow',
      setup_steps: { website: 'done', channels: 'done', email: 'off' },
    })
    setup.state.queue = ['form']
    await setup.finishPiece('form', {
      status: 'skipped',
      line: 'Using your own form · link it later',
      next: { key: 'import', offer: 'past_entries', lines: ['Past entries?'] },
    })
    expect(setup.state.open).toMatchObject({
      key: 'import',
      offer: 'past_entries',
      change: false,
    })
    expect(flowLines(setup).at(-1)).toBe('Past entries?')
    expect(setup.state.queue).toEqual([])

    await setup.finishPiece('import', { status: 'off' })
    expect(setup.state.open.key).toBe('team')
    expect(setup.state.open.offer).toBeNull()
  })

  it("says a piece's next lines, then opens the next piece", async () => {
    const { setup } = start({
      setup_mode: 'flow',
      setup_steps: { website: 'done', channels: 'done', email: 'off' },
    })
    await setup.finishPiece('form', {
      status: 'skipped',
      next: { lines: ['It waits in Still to do.'] },
    })
    expect(flowLines(setup)).toContain('It waits in Still to do.')
    expect(setup.state.open.key).toBe('import')
  })

  it('reopens a done piece on Change and comes back after', async () => {
    const { setup } = start({
      setup_mode: 'flow',
      setup_steps: { website: 'done', channels: 'done', email: 'skipped' },
    })
    await setup.finishPiece('form')
    await setup.finishPiece('import')
    expect(setup.state.open.key).toBe('team')

    setup.startChange('website')
    expect(setup.state.open).toMatchObject({
      key: 'website',
      change: true,
      resume: 'team',
    })
    await setup.finishPiece('website', { line: 'Brand saved' })
    expect(setup.state.open.key).toBe('team')
    expect(flowLines(setup).at(-1)).toBe('Back to your team.')

    setup.startChange('owners')
    expect(setup.state.open.key).toBe('team')
  })

  it('reopens the email piece when a sign-in from Change lands back', () => {
    window.history.replaceState(null, '', '/crm/setup?email_oauth=connected')
    const { setup } = start({
      setup_mode: 'flow',
      setup_steps: { website: 'done', channels: 'done', email: 'done' },
    })
    expect(setup.state.open).toMatchObject({
      key: 'email',
      change: true,
      resume: 'form',
    })
    window.history.replaceState(null, '', '/crm/setup')
  })

  it('maps a step click to Change, back to the set-aside step, or nothing', () => {
    const { setup } = start({
      setup_mode: 'flow',
      setup_steps: { website: 'done', describe: 'skipped' },
    })
    const switches = () =>
      ['website', 'leads', 'team', 'ready'].map(setup.getStepSwitch)
    // on Leads: the done Website opens its Change; the open step and later ones do nothing
    expect(switches()).toEqual(['change', null, null, null])

    setup.switchToStep('website')
    expect(setup.state.open).toMatchObject({ key: 'website', change: true })
    // Changing Website: Leads, set aside, goes back
    expect(switches()).toEqual([null, 'back', null, null])

    setup.switchToStep('leads')
    expect(setup.state.open).toMatchObject({ key: 'channels', change: false })
    expect(flowLines(setup).at(-1)).toBe('Back to how leads reach you.')
    expect(setup.state.messages.at(-2)).toMatchObject({
      kind: 'me',
      text: 'Keep it as it was',
    })
  })

  it('ignores a step click while a save runs', () => {
    const { setup } = start({
      setup_mode: 'flow',
      setup_steps: { website: 'done', describe: 'skipped' },
    })
    setup.switchToStep('website')
    setup.state.busy = true
    setup.switchToStep('leads')
    expect(setup.state.open.key).toBe('website')
    setup.state.busy = false
    setup.switchToStep('leads')
    expect(setup.state.open.key).toBe('channels')
  })

  it('keeps a piece as it was on cancel', () => {
    const { setup } = start({
      setup_mode: 'flow',
      setup_steps: { website: 'done', describe: 'skipped' },
    })
    setup.startChange('website')
    expect(setup.isDone('website')).toBe(true)
    setup.cancelChange()
    expect(setup.state.open).toMatchObject({ key: 'channels', change: false })
    expect(setup.state.messages.at(-2)).toMatchObject({
      kind: 'me',
      text: 'Keep it as it was',
    })
  })

  it("adds a piece's own lines to the open step", () => {
    const { setup } = start({
      setup_mode: 'flow',
      setup_steps: { website: 'done', describe: 'skipped' },
    })
    setup.say('flow', 'Where do leads come from?')
    setup.say('me', 'Email and a spreadsheet')
    expect(setup.state.messages.slice(-2)).toMatchObject([
      { kind: 'flow', text: 'Where do leads come from?', section: 'leads' },
      { kind: 'me', text: 'Email and a spreadsheet', section: 'leads' },
    ])
  })

  it('refuses Change on a step while one of its pieces waits, not on its done sub-steps', async () => {
    const { setup } = start({
      setup_mode: 'flow',
      setup_steps: {
        website: 'done',
        channels: 'done',
        email: 'skipped',
        form: 'skipped',
        import: 'skipped',
      },
    })
    expect(setup.isDone('leads')).toBe(true)
    setup.startChange('channels')
    await setup.finishPiece('channels', { queue: ['form'] })
    expect(setup.state.open.key).toBe('form')
    expect(setup.isDone('leads')).toBe(false)
    expect(setup.getStepSwitch('leads')).toBe(null)
    setup.switchToStep('leads')
    expect(setup.state.open).toMatchObject({ key: 'form' })
    // its result line still redoes it
    setup.startChange('channels')
    expect(setup.state.open).toMatchObject({
      key: 'channels',
      change: true,
      resume: 'form',
    })
  })

  it('redoes a finished sub-step, and goes back to the one it set aside', async () => {
    const { setup } = start({
      setup_mode: 'flow',
      setup_steps: { website: 'done', describe: 'skipped' },
    })
    await setup.finishPiece('channels', {
      line: 'Leads come from Email and Website form',
      queue: ['email', 'form'],
    })
    await setup.skipPiece('email', 'Email skipped for now')
    expect(setup.state.open.key).toBe('form')
    expect(setup.state.messages.at(-2)).toMatchObject({
      kind: 'ok',
      piece: 'email',
    })
    expect(setup.getSubStepAction('email')).toBe('change')
    expect(setup.getSubStepAction('form')).toBe(null)
    // a step with one piece has no sub-step lines
    expect(setup.getSubStepAction('website')).toBe(null)

    setup.startChange('email')
    expect(setup.state.open).toMatchObject({
      key: 'email',
      change: true,
      resume: 'form',
    })
    expect(flowLines(setup).at(-1)).toBe('Changing your inbox.')
    expect(setup.getSubStepAction('email')).toBe('changing')
    expect(setup.setAsideSubStep.value).toBe('form')
    expect(setup.isDone('leads')).toBe(false)

    setup.cancelChange()
    expect(setup.state.open).toMatchObject({ key: 'form', change: false })
    expect(flowLines(setup).at(-1)).toBe('Back to your web form.')
    expect(setup.setAsideSubStep.value).toBe(null)

    setup.startChange('email')
    await setup.finishPiece('email', { line: 'Inbox connected' })
    expect(setup.state.open).toMatchObject({ key: 'form', change: false })
    expect(setup.state.steps.email).toBe('done')
  })

  it('takes a fresh server status over the cached one', async () => {
    const { setup } = start({
      setup_mode: 'flow',
      setup_steps: { website: 'done', describe: 'skipped' },
    })
    status.data = { setup_mode: 'flow', setup_steps: { website: 'skipped' } }
    await nextTick()
    expect(setup.state.steps.website).toBe('skipped')
  })

  it('keeps saved statuses when an older status arrives in the chat', async () => {
    const { setup } = start({ setup_mode: 'flow', setup_steps: {} })
    await setup.finishPiece('website')
    status.data = { setup_mode: 'flow', setup_steps: {} }
    await nextTick()
    expect(setup.state.steps.website).toBe('done')
    expect(setup.state.open.key).toBe('describe')
  })

  it("saves the piece's own status after the others", async () => {
    const { setup } = start({
      setup_mode: 'flow',
      setup_steps: { website: 'done', describe: 'skipped' },
    })
    call.mockClear()
    await setup.finishPiece('channels', {
      steps: { email: 'skipped', form: 'skipped' },
      queue: ['import'],
    })
    const saved = call.mock.calls.map(([, args]) => args.step)
    expect(saved).toEqual(['email', 'form', 'channels'])
  })

  it('keeps the piece open when a status fails to save', async () => {
    const { setup } = start({
      setup_mode: 'flow',
      setup_steps: { website: 'done', describe: 'skipped' },
    })
    // the branch saves, then the piece's own status fails
    call.mockImplementationOnce(call.getMockImplementation())
    call.mockRejectedValueOnce(new Error('offline'))
    const saved = await setup.finishPiece('channels', {
      steps: { email: 'skipped' },
    })
    expect(saved).toBe(false)
    expect(setup.state.steps).toMatchObject({ email: 'skipped' })
    expect(setup.state.steps.channels).toBeUndefined()
    expect(setup.state.open.key).toBe('channels')
  })

  it('hands over to guided Setup once', async () => {
    const { setup, onGuided } = start({ setup_mode: 'flow', setup_steps: {} })
    await setup.setUpMyself()
    status.data = { setup_mode: 'guided', setup_steps: {} }
    await nextTick()
    expect(onGuided).toHaveBeenCalledTimes(1)
  })

  it('falls back when Flow cannot start, and hands over to guided Setup', async () => {
    const { setup, onGuided } = start()
    call.mockRejectedValueOnce(new Error('no model'))
    await setup.startWithFlow()
    expect(setup.state.down).toBe(true)
    expect(setup.state.phase).toBe('chat')

    await setup.setUpMyself()
    expect(call).toHaveBeenLastCalledWith('crm.api.setup.start_setup', {
      setup_mode: 'guided',
    })
    expect(onGuided).toHaveBeenCalledWith('connect_email')
  })

  it('sends typed text through the answer seam', async () => {
    const { setup } = start({ setup_mode: 'flow', setup_steps: {} })
    setup.answer = vi.fn(async () => ({
      text: 'Sure, **later** works.',
      lines: ['That is for Team.'],
    }))
    await setup.send('Can I add WhatsApp later?')
    expect(setup.answer).toHaveBeenCalledWith('Can I add WhatsApp later?', {
      step: 'website',
      preview: setup.setupPreview,
      again: false,
    })
    expect(setup.state.messages.slice(-2)).toMatchObject([
      { kind: 'answer', text: 'Sure, **later** works.' },
      { kind: 'flow', text: 'That is for Team.' },
    ])
  })

  it('fills only the open piece', () => {
    const { setup } = start({ setup_mode: 'flow', setup_steps: {} })
    expect(setup.fillPiece('team', { invites: [] })).toBe(false)
    expect(setup.state.open).toMatchObject({ key: 'website', prefill: null })
    expect(
      setup.fillPiece('website', { brand_name: 'Acme' }, 'no_website'),
    ).toBe(true)
    expect(setup.state.open).toMatchObject({
      prefill: { brand_name: 'Acme' },
      path: 'no_website',
    })
  })

  it('tells the settle seam when a piece ends', async () => {
    const { setup } = start({ setup_mode: 'flow', setup_steps: {} })
    setup.settle = vi.fn()
    await setup.finishPiece('website')
    expect(setup.settle).toHaveBeenLastCalledWith('website')
    await setup.skipPiece('describe')
    expect(setup.settle).toHaveBeenLastCalledWith('describe')
    setup.startChange('website')
    setup.cancelChange()
    expect(setup.settle).toHaveBeenCalledTimes(3)
    expect(setup.settle).toHaveBeenLastCalledWith('website')
  })
})

describe("a done step's lines after a reload", () => {
  const LEADS_DONE = {
    website: 'done',
    channels: 'done',
    email: 'off',
    form: 'off',
    import: 'off',
  }
  const linesOf = (setup, section) =>
    setup.state.messages
      .filter((message) => message.section === section && message.text)
      .map((message) => message.text)
  const reload = () =>
    start({ setup_mode: 'flow', setup_steps: { ...stored } }).setup

  it("keeps Flow's question and the answer under the step's row", async () => {
    const { setup } = start({ setup_mode: 'flow', setup_steps: LEADS_DONE })
    expect(setup.state.open.key).toBe('team')
    await setup.send('Can I invite people later?')
    await setup.skipPiece('team', 'Just me for now')
    await nextTick()

    const reloaded = reload()
    expect(reloaded.state.open.key).toBe('owners')
    expect(linesOf(reloaded, 'team')).toEqual([
      "Welcome back. Let's carry on where you left off.",
      "Next, your team. Who sells with you? I'll invite them.",
      'Can I invite people later?',
      'Just me for now',
    ])
  })

  it('leaves out what the open piece said: it asks once again', async () => {
    const { setup } = start({ setup_mode: 'flow', setup_steps: LEADS_DONE })
    await setup.skipPiece('team', 'Just me for now')
    await nextTick()
    reload()
    await nextTick()

    const reloaded = reload()
    expect(linesOf(reloaded, 'owners')).toEqual([
      "Welcome back. Let's carry on where you left off.",
      'Last, owners. Who should get new leads?',
    ])
    expect(linesOf(reloaded, 'team')).toContain('Just me for now')
  })

  it('draws a step whose statuses moved on from saved data', async () => {
    const { setup } = start({ setup_mode: 'flow', setup_steps: LEADS_DONE })
    await setup.skipPiece('team', 'Just me for now')
    await nextTick()

    // another browser sent the invites since: Flow's question and the step's result line
    stored = { ...stored, team: 'done' }
    expect(linesOf(reload(), 'team')).toEqual([
      "Next, your team. Who sells with you? I'll invite them.",
      'Just you for now',
    ])
  })

  it('forgets the lines on a new run', async () => {
    const { setup } = start({ setup_mode: 'flow', setup_steps: LEADS_DONE })
    await setup.skipPiece('team', 'Just me for now')
    await nextTick()
    expect(localStorage.getItem('crm-flow-setup-transcript')).not.toBe(null)

    const fresh = start({ setup_mode: null, setup_steps: {} }).setup
    await fresh.startWithFlow()
    await nextTick()
    expect(linesOf(fresh, 'team')).toEqual([])
    expect(
      JSON.parse(localStorage.getItem('crm-flow-setup-transcript')).messages,
    ).not.toContainEqual(expect.objectContaining({ text: 'Just me for now' }))
  })
})

describe('preview leads after a reload', () => {
  const LEADS = [
    {
      lead_name: 'Meenal Joshi',
      organization: 'Greenfield',
      source: null,
      status: 'New',
      lead_owner: 'a@example.com',
    },
  ]
  const base = call.getMockImplementation()
  // what get_list answers, call by call; the last answer repeats
  let lists = []
  const listCalls = () =>
    call.mock.calls.filter(([method]) => method === 'frappe.client.get_list')

  beforeEach(() => {
    call.mockImplementation((method, args) => {
      if (method !== 'frappe.client.get_list') return base(method, args)
      return Promise.resolve(lists.length > 1 ? lists.shift() : lists[0])
    })
  })
  afterEach(() => call.mockImplementation(base))

  it('shows the newest leads once an import made them', async () => {
    lists = [LEADS]
    const { setup } = start({
      setup_mode: 'flow',
      setup_steps: { website: 'done', channels: 'done', import: 'done' },
    })
    await vi.waitFor(() => expect(setup.setupPreview.leads).toHaveLength(1))
    expect(setup.setupPreview.leads[0]).toEqual({
      name: 'Meenal Joshi',
      organization: 'Greenfield',
      source: null,
      status: 'New',
      owner: 'a@example.com',
    })
    expect(listCalls()[0][1]).toMatchObject({
      doctype: 'CRM Lead',
      order_by: 'creation desc',
    })
    status.data = { ...status.data }
    await nextTick()
    expect(listCalls()).toHaveLength(1)
  })

  it('asks again on the next status while the CRM has none yet', async () => {
    lists = [[], LEADS]
    const { setup } = start({
      setup_mode: 'flow',
      setup_steps: { website: 'done', channels: 'done', email: 'done' },
    })
    await vi.waitFor(() => expect(listCalls()).toHaveLength(1))
    await nextTick()
    status.data = { ...status.data }
    await vi.waitFor(() => expect(setup.setupPreview.leads).toHaveLength(1))
    expect(listCalls()).toHaveLength(2)
  })

  it("shows the site's leads before a piece made any: samples, a form", async () => {
    lists = [LEADS]
    const { setup } = start({
      setup_mode: 'flow',
      setup_steps: { website: 'done', describe: 'skipped' },
    })
    await vi.waitFor(() => expect(setup.setupPreview.leads).toHaveLength(1))
  })
})

describe('typed text', () => {
  const failing = (kind) =>
    vi.fn(async () => {
      throw Object.assign(new Error('failed'), {
        kind,
        isDown: ['auth', 'transport', 'timeout', 'overloaded'].includes(kind),
      })
    })

  it('shows the AI-failure state when the answer fails', async () => {
    const { setup } = start({ setup_mode: 'flow', setup_steps: {} })
    setup.answer = vi.fn(async () => {
      throw new Error('no model')
    })
    await setup.send('Hello')
    expect(setup.state.down).toBe(true)
    expect(setup.state.typing).toBe(false)
    expect(await setup.send('Again')).toBe(false)
  })

  it('offers Try again first on a rate limit, then the AI-failure state', async () => {
    const { setup } = start({ setup_mode: 'flow', setup_steps: {} })
    setup.answer = failing('rate_limit')
    await setup.send('Hello')
    expect(setup.state).toMatchObject({ down: false, retryFirst: true })
    expect(setup.state.open.key).toBe('website')

    await setup.tryAgain()
    expect(setup.answer).toHaveBeenCalledTimes(2)
    expect(setup.answer.mock.calls[1][0]).toBe('Hello')
    expect(setup.state).toMatchObject({ down: true, retryFirst: false })
    // Try again sends the message again, without a second bubble
    const bubbles = setup.state.messages.filter((m) => m.kind === 'me')
    expect(bubbles).toHaveLength(1)
  })

  it('sends the failed message again on Try again, and keeps the piece', async () => {
    const { setup } = start({ setup_mode: 'flow', setup_steps: {} })
    setup.answer = failing('auth')
    await setup.send('Our site is acme.com')
    expect(setup.state).toMatchObject({
      down: true,
      failed: 'Our site is acme.com',
    })
    expect(setup.state.open.key).toBe('website')

    setup.answer = vi.fn(async () => ({ text: 'Filled it in.' }))
    await setup.tryAgain()
    expect(setup.answer).toHaveBeenCalledWith('Our site is acme.com', {
      step: 'website',
      preview: setup.setupPreview,
      again: true,
    })
    expect(setup.state).toMatchObject({ down: false, failed: null })
    expect(setup.state.messages.at(-1)).toMatchObject({ text: 'Filled it in.' })
  })
})

describe('guided Setup step after the Flow path', () => {
  it('picks the first guided step the Flow path did not cover', () => {
    expect(getGuidedStep({})).toBe('connect_email')
    expect(getGuidedStep({ email: 'skipped' })).toBe('bring_leads')
    expect(getGuidedStep({ email: 'done', import: 'done' })).toBe('invite_team')
    window.needs_password_setup = true
    expect(getGuidedStep({})).toBeUndefined()
  })
})

describe('Ready', () => {
  const ALL_DONE = Object.fromEntries(
    ['website', 'channels', 'email', 'form', 'import', 'team', 'owners'].map(
      (key) => [key, 'done'],
    ),
  )

  it('names a form kept for later as linking it, and a new run forgets it', async () => {
    expect(getPiece('form').todo()).toBe('Put a form on your website')
    rememberLinkLater()
    expect(getPiece('form').todo()).toBe('Link your website form')
    const { setup } = start(undefined, { askSamples: true })
    await setup.startWithFlow()
    expect(getPiece('form').todo()).toBe('Put a form on your website')
  })

  it('goes back to Ready, set aside by a Change made from it', () => {
    const { setup } = start({ setup_mode: 'flow', setup_steps: ALL_DONE })
    expect(setup.state.open.key).toBe('ready')
    expect(setup.getStepSwitch('ready')).toBeNull()
    setup.switchToStep('team')
    expect(setup.state.open).toMatchObject({ key: 'team', resume: 'ready' })
    expect(setup.getStepSwitch('ready')).toBe('back')
    setup.switchToStep('ready')
    expect(setup.state.open.key).toBe('ready')
  })

  it('opens Ready with no line of its own: the folded rows are the summary', () => {
    const { setup } = start({ setup_mode: 'flow', setup_steps: ALL_DONE })
    expect(setup.state.open.key).toBe('ready')
    expect(
      setup.state.messages
        .filter((m) => m.section === 'ready')
        .map((m) => m.text),
    ).toEqual(["Welcome back. Let's carry on where you left off."])
  })

  it('keeps the Leads row short, with the lead count once loaded', () => {
    const leads = getSection('leads')
    const steps = { email: 'done', form: 'done', import: 'skipped' }
    expect(leads.summary({}, steps)).toBe('Email · Form')
    expect(leads.summary({}, steps, { leadCount: 14 })).toBe(
      'Email · Form · 14 leads',
    )
    expect(leads.summary({}, { import: 'done' }, { leadCount: 1 })).toBe(
      'Sheet · 1 lead',
    )
  })

  it('loads the lead count', async () => {
    const { setup } = start({ setup_mode: 'flow', setup_steps: ALL_DONE })
    call.mockResolvedValueOnce(14)
    await setup.loadLeadCount()
    expect(call).toHaveBeenLastCalledWith('frappe.client.get_count', {
      doctype: 'CRM Lead',
    })
    expect(setup.state.leadCount).toBe(14)
  })

  it('completes setup, then opens the CRM and keeps everything else still', async () => {
    window.crm_setup_pending = true
    const { setup } = start({ setup_mode: 'flow', setup_steps: ALL_DONE })
    await setup.openCrm()
    expect(call).toHaveBeenLastCalledWith('crm.api.setup.complete_setup', {
      skip: false,
    })
    expect(window.crm_setup_pending).toBe(false)
    expect(setup.state.opening).toBe(true)
    expect(setup.state.busy).toBe(true)
    setup.startChange('team')
    expect(setup.state.open.key).toBe('ready')
  })

  it('skips from the welcome: setup ends with every step left for Home', async () => {
    window.crm_setup_pending = true
    const { setup } = start()
    const left = ['website', 'channels', 'team', 'owners']
    call.mockResolvedValueOnce({ setup_left: left })
    await setup.skipSetup()
    expect(call).toHaveBeenLastCalledWith('crm.api.setup.complete_setup', {
      skip: true,
    })
    expect(window.crm_setup_pending).toBe(false)
    expect(window.flow_setup_eligible).toBe(true)
    expect(window.flow_setup_left).toEqual(left)
    expect(setup.state.opening).toBe(true)
  })

  it('keeps the setup chat open from Home while steps are left', async () => {
    const { setup } = start({ setup_mode: 'flow', setup_steps: ALL_DONE })
    call.mockResolvedValueOnce({ setup_left: ['email'] })
    await setup.openCrm()
    expect(window.flow_setup_eligible).toBe(true)
    expect(window.flow_setup_left).toEqual(['email'])
  })

  it('stays on Ready when setup cannot be completed', async () => {
    window.crm_setup_pending = true
    const { setup } = start({ setup_mode: 'flow', setup_steps: ALL_DONE })
    call.mockRejectedValueOnce(new Error('offline'))
    await setup.openCrm()
    expect(toast.error).toHaveBeenCalled()
    expect(setup.state.opening).toBe(false)
    expect(setup.state.busy).toBe(false)
    expect(window.crm_setup_pending).toBe(true)
  })

  it('completes setup once on a double click', async () => {
    const { setup } = start({ setup_mode: 'flow', setup_steps: ALL_DONE })
    call.mockClear()
    await Promise.all([setup.openCrm(), setup.openCrm()])
    const completes = call.mock.calls.filter(
      ([method]) => method === 'crm.api.setup.complete_setup',
    )
    expect(completes).toHaveLength(1)
  })

  it('plays a save in the preview before its line, and holds the chat still', async () => {
    vi.useFakeTimers()
    try {
      const { setup } = start({ setup_mode: 'flow', setup_steps: {} })
      const finished = setup.finishPiece('website', {
        line: 'Brand saved',
        applying: 'Setting your brand',
      })
      await vi.advanceTimersByTimeAsync(0)
      expect(setup.state.working).toEqual({
        piece: 'website',
        label: 'Setting your brand',
        done: false,
      })
      expect(setup.state.busy).toBe(true)
      expect(okLines(setup)).toEqual([])
      // saved data reloads under the play, so Draft reads fresh data after it
      expect(status.reload).toHaveBeenCalled()

      await vi.advanceTimersByTimeAsync(APPLY_TIMES.done)
      expect(setup.state.working.done).toBe(true)
      expect(okLines(setup)).toEqual(['Brand saved'])
      expect(setup.state.open.key).toBe('website')

      await vi.advanceTimersByTimeAsync(APPLY_TIMES.after)
      expect(await finished).toBe(true)
      expect(setup.state.working).toBe(null)
      expect(setup.state.busy).toBe(false)
      expect(setup.state.open.key).toBe('describe')
    } finally {
      vi.useRealTimers()
    }
  })

  it('says a line at once when nothing plays', async () => {
    const { setup } = start({ setup_mode: 'flow', setup_steps: {} })
    await setup.finishPiece('website', { line: 'No website' })
    expect(setup.state.working).toBe(null)
    expect(okLines(setup)).toEqual(['No website'])
  })
})

describe('Back to the welcome', () => {
  it('reopens the welcome and clears the cached mode', async () => {
    const { setup, onWelcome } = start({
      setup_mode: 'flow',
      setup_flow_session: 'session-1',
      setup_steps: { website: 'done', describe: 'skipped' },
    })
    call.mockImplementationOnce(() =>
      Promise.resolve({
        setup_mode: null,
        setup_flow_session: null,
        setup_steps: { website: 'done', describe: 'skipped' },
      }),
    )
    await setup.backToStart()
    expect(call).toHaveBeenCalledWith('crm.api.setup.reopen_welcome')
    expect(onWelcome).toHaveBeenCalledOnce()
    expect(status.data).toMatchObject({
      setup_mode: null,
      setup_flow_session: null,
    })
  })

  it('stays in the chat when the server refuses', async () => {
    const { setup, onWelcome } = start({
      setup_mode: 'flow',
      setup_steps: { website: 'done', describe: 'skipped' },
    })
    call.mockImplementationOnce(() => Promise.reject(new Error('refused')))
    await setup.backToStart()
    expect(onWelcome).not.toHaveBeenCalled()
    expect(setup.state.phase).toBe('chat')
    expect(toast.error).toHaveBeenCalled()
  })

  it('forgets the form an earlier run published when a new run starts', async () => {
    localStorage.setItem('crm-flow-setup-published-form', 'contact-us')
    const { setup } = start({
      setup_mode: 'flow',
      setup_steps: { website: 'done', channels: 'done', email: 'skipped' },
    })
    expect(setup.state.open.key).toBe('form')
    expect(localStorage.getItem('crm-flow-setup-published-form')).toBe(
      'contact-us',
    )

    await start(undefined, { askSamples: true }).setup.startWithFlow()
    expect(localStorage.getItem('crm-flow-setup-published-form')).toBe(null)
  })

  it('carries on with done steps folded when Flow is picked again', async () => {
    const { setup } = start({
      setup_mode: null,
      setup_steps: { website: 'done', channels: 'done', email: 'skipped' },
    })
    expect(setup.state.phase).toBe('welcome')
    await setup.startWithFlow()
    expect(setup.state.open.key).toBe('form')
    expect(flowLines(setup)).toContain(
      "Welcome back. Let's carry on where you left off.",
    )
    // each answered step keeps its result line, the open Leads step's sub-steps too
    const folded = setup.state.messages.filter((m) => m.kind === 'ok')
    expect(folded.map((m) => [m.section, m.piece])).toEqual([
      ['sample_data', 'sample_data'],
      ['website', 'website'],
      ['leads', 'channels'],
      ['leads', 'email'],
    ])
  })

  it('leaves the cache alone when it has none', async () => {
    status.data = null
    call.mockImplementationOnce(() => Promise.resolve({ setup_mode: null }))
    await reopenWelcome()
    expect(status.data).toBe(null)
  })
})

describe('Sample data', () => {
  const ask = { askSamples: true }

  it('is asked first in every run, then goes on to the first step', async () => {
    const { setup } = start(undefined, ask)
    await setup.startWithFlow()
    expect(setup.state.open.key).toBe('sample_data')
    expect(flowLines(setup)[1]).toMatch(/^Want sample data/)
    await setup.finishPiece('sample_data', { line: 'Adding sample data' })
    expect(setup.state.open.key).toBe('website')
    expect(setup.isDone('sample_data')).toBe(true)
    // the answer is a server step, so a reload or another browser never asks again
    expect(call).toHaveBeenCalledWith('crm.api.setup.set_step', {
      step: 'sample_data',
      status: 'done',
    })
  })

  it('asks to keep or remove sample data guided Setup left', async () => {
    const { setup } = start(
      { setup_mode: null, setup_steps: {}, sample_data: 'ready' },
      ask,
    )
    await setup.startWithFlow()
    expect(setup.state.open.key).toBe('sample_data')
    expect(flowLines(setup)[1]).toMatch(/^Your CRM already has sample data/)
  })

  it('is asked once: a reload remembers the answer', () => {
    const { setup } = start({
      setup_mode: 'flow',
      setup_steps: { sample_data: 'skipped' },
    })
    expect(setup.state.open.key).toBe('website')
    expect(setup.state.messages.slice(0, 2)).toMatchObject([
      { kind: 'flow', section: 'sample_data' },
      { kind: 'ok', section: 'sample_data', text: 'No sample data' },
    ])
  })

  it('adds sample data in the background and marks it creating', async () => {
    const { setup } = start({ setup_mode: 'flow', setup_steps: {} }, ask)
    call.mockImplementationOnce(() =>
      Promise.resolve({ sample_data: 'creating' }),
    )
    expect(await setup.addSampleData()).toBe(true)
    expect(call).toHaveBeenCalledWith('crm.api.setup.add_sample_data')
    expect(status.data.sample_data).toBe('creating')
    expect(setup.state.busy).toBe(false)
  })

  it('follows the job: ready reloads the status and the preview, failed shows Try again', () => {
    const handlers = {}
    const socket = { on: (event, fn) => (handlers[event] = fn), off: vi.fn() }
    const hasSampleData = ref(false)
    const { setup } = start(
      {
        setup_mode: 'flow',
        setup_steps: { sample_data: 'done' },
        sample_data: 'creating',
      },
      { socket, hasSampleData },
    )
    handlers.crm_demo_data_failed()
    expect(status.data.sample_data).toBe('failed')
    expect(getSection('sample_data').retry.when(status.data)).toBe(true)

    handlers.crm_demo_data_ready()
    expect(status.reload).toHaveBeenCalled()
    expect(hasSampleData.value).toBe(true)

    setup.dispose()
    expect(socket.off).toHaveBeenCalledWith(
      'crm_demo_data_ready',
      expect.any(Function),
    )
  })

  it('removes sample data and leaves the sample leads out of the lead count', async () => {
    const hasSampleData = ref(true)
    const { setup } = start(
      {
        setup_mode: 'flow',
        setup_steps: { sample_data: 'done' },
        sample_data: 'ready',
        sample_records: { leads: 12, deals: 7 },
      },
      { hasSampleData },
    )
    call.mockImplementationOnce(() => Promise.resolve(40))
    await setup.loadLeadCount()
    expect(setup.state.leadCount).toBe(28)

    expect(await setup.removeSampleData()).toBe(true)
    expect(call).toHaveBeenCalledWith('crm.api.settings.discard_demo_data')
    expect(status.data).toMatchObject({
      sample_data: 'none',
      sample_records: { leads: 0, deals: 0 },
    })
    expect(hasSampleData.value).toBe(false)
  })

  it('draws the Samples row from the live state', () => {
    const summary = (status) => getSection('sample_data').summary(status)
    expect(summary({ sample_data: 'creating' })).toBe('Adding sample data')
    expect(getSection('sample_data').isBusy({ sample_data: 'creating' })).toBe(
      true,
    )
    expect(
      summary({
        sample_data: 'ready',
        sample_records: { leads: 12, deals: 7 },
      }),
    ).toBe('12 leads, 7 deals')
    expect(summary({ sample_data: 'failed' })).toBe('Could not add sample data')
    expect(summary({ sample_data: 'none' })).toBe('No sample data')
  })
})
