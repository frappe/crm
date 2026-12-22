import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { effectScope, reactive } from 'vue'

// A Flow that plays recorded runs: each run or resume appends the next batch of rows.
const flow = { log: [], runs: [], seq: 0, cancelling: null }
let stored = {}
const status = reactive({ data: null, reload: vi.fn() })

const call = vi.fn(async (method, args) => {
  switch (method) {
    case 'frappe.flow.api.create_session':
      return { name: 'S-1' }
    case 'frappe.flow.api.run':
    case 'frappe.flow.api.resume':
      play(flow.runs.shift())
      return { run: 'R-1', status: 'started' }
    case 'frappe.flow.api.entries':
      return { entries: flow.log.filter((row) => row.seq > args.since) }
    case 'frappe.flow.api.cancel_pending':
      await flow.cancelling
      return { status: 'cancelled' }
    case 'frappe.flow.api.is_enabled':
      return true
    case 'crm.api.setup.set_step':
      stored = { ...stored, [args.step]: args.status }
      return { setup_steps: stored }
    default:
      return { setup_steps: stored }
  }
})

function play(rows = []) {
  for (const row of rows) flow.log.push({ ...row, seq: ++flow.seq })
}

vi.mock('frappe-ui', () => ({
  call: (...args) => call(...args),
  frappeRequest: vi.fn(),
  createResource: () => status,
  toast: { error: vi.fn() },
}))

const { createFlowSetup } = await import('@/components/FlowSetup/flowSetup')
const { createSetupAgent, withContext, FIRST_EVENT_TIMEOUT, SILENCE_TIMEOUT } =
  await import('@/components/FlowSetup/setupAgent')

const said = (text) => [
  { type: 'run_started' },
  { type: 'assistant_message', content: [{ type: 'text', text }] },
  { type: 'run_ended', reason: 'completed' },
]
const fills = (calls, text = '') => [
  { type: 'run_started' },
  ...(text
    ? [{ type: 'assistant_message', content: [{ type: 'text', text }] }]
    : []),
  {
    type: 'approval_required',
    calls: calls.map(([id, step, values, path]) => ({
      id,
      name: 'crm__fill_piece',
      args: { step, values, path },
    })),
  },
  { type: 'run_ended', reason: 'paused' },
]
const fails = (kind) => [
  { type: 'run_started' },
  { type: 'run_error', message: 'Provider (429): slow down', kind },
  { type: 'run_ended', reason: 'error' },
]

let scope
// the sample data question is answered, so Website opens first; the step-by-step path, so Channels follows
function start(data = { setup_mode: 'flow', setup_steps: {} }) {
  if (!('sample_data' in data.setup_steps))
    data = {
      ...data,
      setup_steps: {
        sample_data: 'skipped',
        describe: 'skipped',
        ...data.setup_steps,
      },
    }
  stored = { ...data.setup_steps }
  status.data = data
  scope = effectScope()
  return scope.run(() => {
    const setup = createFlowSetup({ onGuided: vi.fn() })
    const agent = createSetupAgent(setup)
    Object.assign(setup, {
      answer: agent.answer,
      retry: agent.retry,
      settle: agent.settle,
    })
    return { setup, agent }
  })
}

const calls = (method) =>
  call.mock.calls.filter(([name]) => name === method).map(([, args]) => args)
const last = (setup) => setup.state.messages.at(-1)

beforeEach(() => {
  Object.assign(flow, { log: [], runs: [], seq: 0, cancelling: null })
  call.mockClear()
})
afterEach(() => {
  scope?.stop()
  vi.useRealTimers()
})

describe('setup agent', () => {
  it('starts a crm/setup session on the first message and stores it', async () => {
    const { setup } = start()
    flow.runs.push(said('Sure, WhatsApp can come **later**.'))
    await setup.send('Can I add WhatsApp later?')

    expect(calls('frappe.flow.api.create_session')).toEqual([
      { agent: 'crm/setup', approval_mode: 'Ask' },
    ])
    expect(calls('crm.api.setup.start_setup')).toEqual([
      { setup_mode: 'flow', flow_session: 'S-1' },
    ])
    const [{ session, message }] = calls('frappe.flow.api.run')
    expect(session).toBe('S-1')
    expect(message).toBe(
      'Context: the open setup step is "website". Its piece holds {"brand_name":""}.\n\nCan I add WhatsApp later?',
    )
    expect(last(setup)).toMatchObject({
      kind: 'answer',
      text: 'Sure, WhatsApp can come **later**.',
    })
  })

  it('continues the same session for the next message', async () => {
    const { setup } = start()
    flow.runs.push(said('One.'), said('Two.'))
    await setup.send('First')
    await setup.send('Second')
    expect(calls('frappe.flow.api.create_session')).toHaveLength(1)
    expect(calls('frappe.flow.api.run').map((args) => args.session)).toEqual([
      'S-1',
      'S-1',
    ])
    expect(last(setup).text).toBe('Two.')
  })

  it('prefills the open piece, then closes the fill with no model turn once saved', async () => {
    const { setup, agent } = start()
    flow.runs.push(
      fills([['c1', 'website', { domain: 'acme.com', brand_name: 'Acme' }]]),
    )
    await setup.send('We are Acme, acme.com')
    expect(setup.state.open).toMatchObject({
      key: 'website',
      prefill: { domain: 'acme.com', brand_name: 'Acme' },
      path: null,
    })
    // Flow said nothing before the call: CRM says what happened
    expect(last(setup)).toMatchObject({
      kind: 'flow',
      text: 'I filled it in below. Check it, then save.',
    })

    await setup.finishPiece('website', { line: 'Saved' })
    await vi.waitFor(() =>
      expect(calls('frappe.flow.api.cancel_pending')).toEqual([
        { session: 'S-1' },
      ]),
    )
    // CRM's own line says it: Flow is not woken to say "Saved"
    expect(calls('frappe.flow.api.resume')).toHaveLength(0)
    expect(setup.state.messages.some((row) => row.text === 'Saved')).toBe(true)
    expect(agent.chat.state).toMatchObject({
      status: 'answered',
      approval: null,
    })
    expect(setup.state.open.key).toBe('channels')
  })

  it('switches the piece to the path Flow picked', async () => {
    const { setup } = start()
    flow.runs.push(
      fills([['c1', 'website', {}, 'no_website']], 'No site, fine.'),
    )
    await setup.send("We don't have a website")
    expect(setup.state.open).toMatchObject({ path: 'no_website' })
    expect(last(setup)).toMatchObject({
      kind: 'answer',
      text: 'No site, fine.',
    })
  })

  it('says so when Flow fills a step that is not open, and stays put', async () => {
    const { setup } = start()
    flow.runs.push(
      fills(
        [['c1', 'team', { invites: [{ email: 'a@acme.com', role: 'user' }] }]],
        'I can invite Ana.',
      ),
    )
    await setup.send('Invite a@acme.com')
    expect(setup.state.open).toMatchObject({ key: 'website', prefill: null })
    expect(setup.state.messages.slice(-2)).toMatchObject([
      { kind: 'answer', text: 'I can invite Ana.' },
      { kind: 'flow', text: "That's for Team. We'll come to it in turn." },
    ])

    // the fill waits for its step, and prefills it when Team opens
    await setup.finishPiece('website')
    expect(calls('frappe.flow.api.resume')).toHaveLength(0)
    await setup.finishPiece('channels', {
      steps: { email: 'skipped', form: 'skipped', import: 'skipped' },
    })
    expect(setup.state.open).toMatchObject({
      key: 'team',
      prefill: { invites: [{ email: 'a@acme.com', role: 'user' }] },
    })
    expect(calls('frappe.flow.api.cancel_pending')).toHaveLength(0)
    await setup.finishPiece('team')
    expect(calls('frappe.flow.api.cancel_pending')).toHaveLength(1)
    expect(calls('frappe.flow.api.resume')).toHaveLength(0)
  })

  it('fills the piece again when it reopens after a Change', async () => {
    const { setup } = start({
      setup_mode: 'flow',
      setup_steps: { website: 'done' },
    })
    flow.runs.push(fills([['c1', 'channels', { channels: ['email'] }]]))
    await setup.send('Leads come by email')
    setup.startChange('website')
    expect(setup.state.open.key).toBe('website')
    await setup.finishPiece('website')
    expect(calls('frappe.flow.api.resume')).toHaveLength(0)
    expect(setup.state.open).toMatchObject({
      key: 'channels',
      prefill: { channels: ['email'] },
    })
  })

  it('ignores an empty fill, so the picks stay', async () => {
    const { setup } = start({
      setup_mode: 'flow',
      setup_steps: { website: 'done' },
    })
    setup.fillPiece('channels', { channels: ['email'] })
    flow.runs.push(fills([['c1', 'channels', { channels: [] }]]))
    await setup.send('Add ana@acme.com as a manager')
    expect(setup.state.open.prefill).toEqual({ channels: ['email'] })
    expect(last(setup).text).toBe(
      "That doesn't fit this step. Use the piece below.",
    )
  })

  it('points to Change when Flow fills a step that is done', async () => {
    const { setup } = start({
      setup_mode: 'flow',
      setup_steps: { website: 'done' },
    })
    flow.runs.push(fills([['c1', 'website', { brand_name: 'Acme' }]]))
    await setup.send('Rename us to Acme')
    expect(last(setup).text).toBe(
      'Website is already set. Press Change on it to edit it.',
    )
  })

  it('answers a waiting fill_piece with the next typed message', async () => {
    const { setup } = start()
    flow.runs.push(
      fills([['c1', 'website', { brand_name: 'Acme' }]]),
      fills([['c2', 'website', { brand_name: 'Acme Inc' }]], 'Updated.'),
    )
    await setup.send('Acme')
    await setup.send('Actually, Acme Inc')
    expect(calls('frappe.flow.api.run')).toHaveLength(1)
    const [{ answers }] = calls('frappe.flow.api.resume')
    expect(JSON.parse(answers.c1)).toMatchObject({ filled: false })
    expect(JSON.parse(answers.c1).message).toContain('Actually, Acme Inc')
    expect(setup.state.open.prefill).toEqual({ brand_name: 'Acme Inc' })
    expect(last(setup).text).toBe('Updated.')
  })

  it('closes the fill when a filled piece is skipped', async () => {
    const { setup } = start()
    flow.runs.push(fills([['c1', 'website', { brand_name: 'Acme' }]]))
    await setup.send('Acme')
    await setup.skipPiece('website')
    expect(calls('frappe.flow.api.cancel_pending')).toHaveLength(1)
    expect(calls('frappe.flow.api.resume')).toHaveLength(0)
  })

  it('leaves Flow alone when no fill_piece waits', async () => {
    const { setup } = start()
    await setup.finishPiece('website')
    expect(calls('frappe.flow.api.resume')).toHaveLength(0)
    expect(calls('frappe.flow.api.cancel_pending')).toHaveLength(0)
  })

  it('shows the AI-failure state on a provider that is down', async () => {
    const { setup } = start()
    flow.runs.push(fails('auth'))
    await setup.send('Hello')
    expect(setup.state).toMatchObject({ down: true, failed: 'Hello' })
  })

  it('retries first on a rate limit, then sends the same message again', async () => {
    const { setup } = start()
    flow.runs.push(fails('rate_limit'), said('Hi.'))
    await setup.send('Hello')
    expect(setup.state).toMatchObject({ down: false, retryFirst: true })
    await setup.tryAgain()
    const runs = calls('frappe.flow.api.run')
    expect(runs).toHaveLength(2)
    expect(runs[1].message).toBe(runs[0].message)
    expect(calls('frappe.flow.api.rewind')).toEqual([])
    expect(setup.state).toMatchObject({ down: false, retryFirst: false })
    expect(last(setup).text).toBe('Hi.')
  })

  it('takes a message Flow logged back out before Try again sends it', async () => {
    // a follow-up's log is read on a 4 s timer
    vi.useFakeTimers()
    const { setup } = start()
    const settled = async (promise) => {
      await vi.advanceTimersByTimeAsync(5000)
      await promise
    }
    flow.runs.push(said('Hi.'))
    await settled(setup.send('Hello'))
    // seqs 1–3 are the first turn; this run_started is 4
    flow.runs.push([
      { type: 'run_started', parent_seq: 3 },
      { type: 'user_message', parent_seq: 4, content: 'Add my team' },
      ...fails('rate_limit').slice(1),
    ])
    await settled(setup.send('Add my team'))
    expect(setup.state.retryFirst).toBe(true)

    flow.runs.push(said('Done.'))
    await settled(setup.tryAgain())
    expect(calls('frappe.flow.api.rewind')).toEqual([
      { session: 'S-1', target_seq: 3 },
    ])
    const runs = calls('frappe.flow.api.run')
    expect(runs).toHaveLength(3)
    expect(runs[2].message).toBe(runs[1].message)
    expect(last(setup).text).toBe('Done.')
  })

  it('treats an unknown error like a rate limit, and a second one as down', async () => {
    const { setup } = start()
    flow.runs.push(fails(undefined), fails('unknown'))
    await setup.send('Hello')
    expect(setup.state.retryFirst).toBe(true)
    await setup.tryAgain()
    expect(setup.state.down).toBe(true)
  })

  it('shows the AI-failure state when Flow cannot start', async () => {
    const { setup } = start()
    call.mockImplementationOnce(async () => {
      throw new Error('Flow Model is disabled')
    })
    await setup.send('Hello')
    expect(setup.state.down).toBe(true)
    expect(calls('frappe.flow.api.run')).toHaveLength(0)
  })

  it('gives up when no event comes within 20 seconds', async () => {
    vi.useFakeTimers()
    const { setup } = start()
    flow.runs.push([])
    const sent = setup.send('Hello')
    await vi.advanceTimersByTimeAsync(FIRST_EVENT_TIMEOUT + 2000)
    await sent
    expect(setup.state).toMatchObject({ down: true, typing: false })
    expect(calls('frappe.flow.api.abort')).toHaveLength(1)
  })

  it('sends the message again on Try again after a timeout', async () => {
    vi.useFakeTimers()
    const { setup } = start()
    flow.runs.push([])
    const sent = setup.send('Hello')
    await vi.advanceTimersByTimeAsync(FIRST_EVENT_TIMEOUT + 2000)
    await sent
    expect(setup.state.down).toBe(true)

    flow.runs.push(said('Hi.'))
    const again = setup.tryAgain()
    await vi.advanceTimersByTimeAsync(5000)
    await again
    expect(calls('frappe.flow.api.run')).toHaveLength(2)
    expect(setup.state).toMatchObject({ down: false })
    expect(last(setup).text).toBe('Hi.')
  })

  it('gives up on a run that goes quiet', async () => {
    vi.useFakeTimers()
    const { setup } = start()
    flow.runs.push([{ type: 'run_started' }])
    const sent = setup.send('Hello')
    await vi.advanceTimersByTimeAsync(SILENCE_TIMEOUT + 6000)
    await sent
    expect(setup.state).toMatchObject({ down: true, typing: false })
  })

  it('holds a message typed after a save until the fill is closed', async () => {
    const { setup } = start()
    flow.runs.push(fills([['c1', 'website', { brand_name: 'Acme' }]]))
    await setup.send('Acme')
    let closed
    flow.cancelling = new Promise((resolve) => (closed = resolve))
    await setup.finishPiece('website')
    flow.runs.push(said('Leads.'))
    const sent = setup.send('What next?')
    await new Promise((resolve) => setTimeout(resolve, 50))
    // neither answers the closing batch nor starts a run before Flow has closed it
    expect(calls('frappe.flow.api.resume')).toHaveLength(0)
    expect(calls('frappe.flow.api.run')).toHaveLength(1)
    closed()
    await sent
    expect(calls('frappe.flow.api.run')).toHaveLength(2)
    expect(last(setup).text).toBe('Leads.')
  })

  it('sends the next message as a new run once a save closed the fill', async () => {
    const { setup } = start()
    flow.runs.push(fills([['c1', 'website', { brand_name: 'Acme' }]]))
    await setup.send('Acme')
    await setup.finishPiece('website')
    await vi.waitFor(() =>
      expect(calls('frappe.flow.api.cancel_pending')).toHaveLength(1),
    )
    flow.runs.push(said('Leads.'))
    await setup.send('What next?')
    expect(calls('frappe.flow.api.run')).toHaveLength(2)
    expect(calls('frappe.flow.api.resume')).toHaveLength(0)
    expect(last(setup).text).toBe('Leads.')
  })

  it('waits past 20 seconds once Flow has started answering', async () => {
    vi.useFakeTimers()
    const { setup } = start()
    flow.runs.push([{ type: 'run_started' }])
    const sent = setup.send('Hello')
    await vi.advanceTimersByTimeAsync(FIRST_EVENT_TIMEOUT + 8000)
    expect(setup.state).toMatchObject({ down: false, typing: true })
    play(said('Hi.').slice(1))
    await vi.advanceTimersByTimeAsync(4000)
    await sent
    expect(last(setup).text).toBe('Hi.')
  })

  it('reads the stored session before the first message after a reload', async () => {
    play(fills([['c9', 'website', { brand_name: 'Acme' }]]))
    const { setup } = start({
      setup_mode: 'flow',
      setup_flow_session: 'S-1',
      setup_steps: {},
    })
    flow.runs.push(said('Changed.'))
    // typed at once: the paused call takes it, never a refused run
    await setup.send('Call us Acme Inc')
    expect(calls('frappe.flow.api.run')).toHaveLength(0)
    expect(calls('frappe.flow.api.resume')).toHaveLength(1)
    expect(last(setup).text).toBe('Changed.')
  })

  it('ends a pending wait when the page closes', async () => {
    const { setup, agent } = start()
    flow.runs.push([])
    const sent = setup.send('Hello')
    await vi.waitFor(() => expect(calls('frappe.flow.api.run')).toHaveLength(1))
    agent.dispose()
    await sent
    expect(setup.state.typing).toBe(false)
  })

  it('picks the stored session up after a reload, with its waiting fill', async () => {
    play([
      { type: 'run_started' },
      {
        type: 'approval_required',
        calls: [
          {
            id: 'c9',
            name: 'crm__fill_piece',
            args: { step: 'channels', values: { channels: ['email'] } },
          },
        ],
      },
      { type: 'run_ended', reason: 'paused' },
    ])
    const { setup } = start({
      setup_mode: 'flow',
      setup_flow_session: 'S-1',
      setup_steps: { website: 'done' },
    })
    await vi.waitFor(() =>
      expect(setup.state.open.prefill).toEqual({ channels: ['email'] }),
    )
    expect(calls('frappe.flow.api.create_session')).toHaveLength(0)
    await setup.finishPiece('channels')
    expect(calls('frappe.flow.api.cancel_pending')).toEqual([
      { session: 'S-1' },
    ])
  })
})

describe('withContext', () => {
  it('sends the open step and what its piece holds', () => {
    const preview = {
      brand: { name: '' },
      channels: [],
      form: { title: '', fields: [] },
      invites: [{ email: 'a@acme.com', role: 'user' }],
      owners: { mode: '', users: [] },
    }
    expect(withContext('Add Ana', 'team', preview)).toBe(
      'Context: the open setup step is "team". Its piece holds {"invites":[{"email":"a@acme.com","role":"user"}]}.\n\nAdd Ana',
    )
    expect(withContext('Hi', null, preview)).toBe('Hi')
  })
})

describe('run_error kind', () => {
  it('is kept when the event is folded', async () => {
    const { foldFlowEvent } = await import('@/components/FlowChat/flowEvents')
    const state = { status: 'working' }
    foldFlowEvent(state, {}, { type: 'run_error', message: 'x', kind: 'auth' })
    expect(state).toMatchObject({ status: 'error', errorKind: 'auth' })
    foldFlowEvent(state, {}, { type: 'run_error', message: 'x' })
    expect(state.errorKind).toBe('unknown')
  })
})
