import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createApp, effectScope, h, nextTick, reactive } from 'vue'

/*
 * The describe-first card (#4362): the step, Flow's follow-up questions through
 * the setup agent, and the card saving to the draft before Flow gets each answer.
 */

// A Flow that plays recorded runs: each run or resume appends the next batch of rows.
const flow = { log: [], runs: [], seq: 0, drafts: {} }
let stored = {}
// the server's draft (save_setup_draft merges what it is given)
let savedDraft = {}
const status = reactive({ data: null, reload: vi.fn() })
const draft = reactive({
  data: null,
  reload: vi.fn(async () => (draft.data = { ...savedDraft })),
  setData: (data) => (draft.data = data),
})

// methods that fail once, as a dropped request does
const failing = new Set()

const call = vi.fn(async (method, args) => {
  if (failing.delete(method)) throw new Error('Request failed')
  switch (method) {
    case 'frappe.flow.api.create_session':
      return { name: 'S-1' }
    case 'frappe.flow.api.resume':
      // the approved draft_setup writes the draft, as its tool does
      if (Object.values(args.answers ?? {}).includes('Approve'))
        savedDraft = { ...savedDraft, parts: { ...flow.drafts } }
    // falls through: the run plays on
    case 'frappe.flow.api.run':
      play(flow.runs.shift())
      return { run: 'R-1', status: 'started' }
    case 'frappe.flow.api.entries':
      return { entries: flow.log.filter((row) => row.seq > args.since) }
    case 'frappe.flow.api.cancel_pending':
      return { status: 'cancelled' }
    case 'crm.api.setup.draft.save_setup_draft':
      savedDraft = { ...savedDraft, ...args }
      return { ...savedDraft }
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

// renders its label, so a test finds a button by it
const stub = (tag) => ({
  inheritAttrs: false,
  setup:
    (_, { attrs, slots }) =>
    () =>
      h(tag, attrs, slots.default?.() ?? attrs.label),
})
const field = (tag) => ({
  props: ['modelValue'],
  emits: ['update:modelValue'],
  setup:
    (props, { emit }) =>
    () =>
      h(tag, {
        value: props.modelValue,
        onInput: (event) => emit('update:modelValue', event.target.value),
      }),
})

vi.mock('frappe-ui', () => ({
  call: (...args) => call(...args),
  frappeRequest: vi.fn(),
  createResource: ({ url }) =>
    url.endsWith('get_setup_draft') ? draft : status,
  toast: { error: vi.fn(), info: vi.fn() },
  Button: stub('button'),
  ItemListRow: stub('div'),
  LoadingIndicator: stub('span'),
  Textarea: field('textarea'),
  TextInput: field('input'),
  FileUploader: {
    emits: ['success'],
    setup:
      (_, { slots }) =>
      () =>
        slots.default({ openFileSelector: vi.fn(), uploading: false }),
  },
}))
vi.mock('@/composables/homeWidget', () => ({ refreshHome: vi.fn() }))

const { getNextPieceKey, getPiece } = await import(
  '@/components/FlowSetup/steps'
)
const { createFlowSetup } = await import('@/components/FlowSetup/flowSetup')
const { createSetupAgent, withContext } = await import(
  '@/components/FlowSetup/setupAgent'
)
const { default: DescribePiece } = await import(
  '@/components/FlowSetup/pieces/DescribePiece.vue'
)

const said = (text) => [
  { type: 'run_started' },
  { type: 'assistant_message', content: [{ type: 'text', text }] },
  { type: 'run_ended', reason: 'completed' },
]
const pauses = (name, args, text = '') => [
  { type: 'run_started' },
  ...(text
    ? [{ type: 'assistant_message', content: [{ type: 'text', text }] }]
    : []),
  {
    type: 'approval_required',
    calls: [{ id: `${name}-${flow.seq}`, name: `crm__${name}`, args }],
  },
  { type: 'run_ended', reason: 'paused' },
]
const BRAND_PART = {
  values: { brand_name: 'Meridian Pumps' },
  guesses: ['brand_name'],
  edited: false,
}
const QUESTION = {
  question: 'Which orders need a credit check?',
  choices: ['Every order', 'Something else', 'Only new customers'],
  number: 1,
  total: 2,
}

// Website is answered, so the card is the open piece
const DESCRIBING = { sample_data: 'skipped', website: 'done' }

let scope
let app
function start(steps = DESCRIBING, { completed = false } = {}) {
  stored = { ...steps }
  status.data = {
    setup_mode: 'flow',
    setup_completed: completed,
    setup_steps: { ...steps },
  }
  scope = effectScope()
  return scope.run(() => {
    const setup = createFlowSetup({ onGuided: vi.fn() })
    const agent = createSetupAgent(setup)
    Object.assign(setup, {
      answer: agent.answer,
      answerFollowUp: agent.answerFollowUp,
      asking: agent.asking,
      drafting: agent.drafting,
      approveDraft: agent.approveDraft,
      stopDraft: agent.stopDraft,
      idle: agent.idle,
      retry: agent.retry,
      settle: agent.settle,
    })
    return { setup, agent }
  })
}

/* A fresh run: Website is saved and the card opens after it, with no line yet. */
async function startFresh() {
  const started = start({ sample_data: 'skipped' })
  await started.setup.finishPiece('website', { line: 'Brand saved' })
  return started
}

function mountPiece(setup) {
  const root = document.createElement('div')
  app = createApp(DescribePiece)
  app.config.globalProperties.__ = __
  app.provide('flowSetup', setup)
  app.mount(root)
  return root
}

// Flow's log is polled every second
const until = (check) => vi.waitFor(check, { timeout: 5000 })
const calls = (method) =>
  call.mock.calls.filter(([name]) => name === method).map(([, args]) => args)
const callIndex = (method) =>
  call.mock.calls.findIndex(([name]) => name === method)
const buttonOf = (root, label) =>
  [...root.querySelectorAll('button')].find(
    (button) => button.textContent.trim() === label,
  )
const linesOf = (setup, section) =>
  setup.state.messages
    .filter((message) => message.section === section)
    .map(({ kind, text }) => [kind, text])

beforeEach(() => {
  failing.clear()
  Object.assign(flow, { log: [], runs: [], seq: 0, drafts: {} })
  savedDraft = {}
  draft.data = null
  draft.reload.mockClear()
  call.mockClear()
  localStorage.clear()
})
afterEach(() => {
  app?.unmount()
  app = null
  scope?.stop()
})

describe('the describe step', () => {
  it('opens after Website on a fresh run, then Channels', () => {
    const website = { sample_data: 'done', website: 'done' }
    expect(getNextPieceKey(website)).toBe('describe')
    expect(getNextPieceKey({ ...website, describe: 'done' })).toBe('channels')
    expect(getNextPieceKey({ ...website, describe: 'skipped' })).toBe(
      'channels',
    )
  })

  it('never opens on a site past Channels', () => {
    const past = { sample_data: 'done', website: 'done', channels: 'done' }
    expect(getPiece('describe').isDue(past)).toBe(false)
    expect(getNextPieceKey({ ...past, email: 'off', form: 'off' })).toBe(
      'import',
    )
    expect(
      getNextPieceKey({ ...past, email: 'off', form: 'off', import: 'off' }),
    ).toBe('team')
  })

  it('never opens on a completed setup reopened from Home', async () => {
    const completed = { completed: true }
    expect(getPiece('describe').isDue({}, completed)).toBe(false)
    expect(
      getNextPieceKey({ sample_data: 'skipped', website: 'done' }, completed),
    ).toBe('channels')

    const { setup } = start({ website: 'done' }, completed)
    expect(setup.state.open.key).toBe('sample_data')
    await setup.skipPiece('sample_data')
    expect(setup.state.open.key).toBe('channels')
    expect(draft.reload).not.toHaveBeenCalled()
  })

  it('sends Flow no step context', () => {
    expect(withContext('We sell solar panels', 'describe', {})).toBe(
      'We sell solar panels',
    )
  })
})

describe('follow-up questions', () => {
  it('shows the waiting question without a stray Something else, and no line of its own', async () => {
    const { setup, agent } = start()
    flow.runs.push(pauses('ask_follow_up', QUESTION, 'Two things.'))
    await setup.send('We sell pumps to factories')

    expect(agent.asking.value).toMatchObject({
      question: QUESTION.question,
      choices: ['Every order', 'Only new customers'],
      number: 1,
      total: 2,
    })
    expect(setup.state.messages.at(-1)).toMatchObject({
      kind: 'answer',
      text: 'Two things.',
    })
  })

  it('takes typed text as the answer to the waiting question', async () => {
    const { setup, agent } = start()
    flow.runs.push(pauses('ask_follow_up', QUESTION))
    await setup.send('We sell pumps to factories')
    // a question with no reply text gets no "doesn't fit" line
    expect(setup.state.messages.at(-1).kind).toBe('me')

    flow.runs.push(said('Got it.'))
    await setup.send('Orders above 5 lakh')
    const [resume] = calls('frappe.flow.api.resume')
    expect(Object.values(resume.answers)).toEqual([
      JSON.stringify({ answer: 'Orders above 5 lakh' }),
    ])
    expect(agent.asking.value).toBeNull()
  })

  it('answers a skipped question with { skipped: true }', async () => {
    const { setup } = start()
    flow.runs.push(pauses('ask_follow_up', QUESTION))
    await setup.send('We sell pumps to factories')

    flow.runs.push(said('Fine.'))
    await setup.replyToFollowUp({ skipped: true }, 'Skip this one')
    const [resume] = calls('frappe.flow.api.resume')
    expect(Object.values(resume.answers)).toEqual([
      JSON.stringify({ skipped: true }),
    ])
    expect(linesOf(setup, 'about').slice(-2)).toEqual([
      ['me', 'Skip this one'],
      ['answer', 'Fine.'],
    ])
  })

  it('answers the same question again on Try again after a failed answer', async () => {
    const { setup } = start()
    flow.runs.push(pauses('ask_follow_up', QUESTION))
    await setup.send('We sell pumps to factories')

    failing.add('frappe.flow.api.resume')
    await setup.replyToFollowUp({ skipped: true }, 'Skip this one')
    expect(setup.state.failed).toBe('Skip this one')

    flow.runs.push(said('Fine.'))
    await setup.tryAgain()
    const [, retried] = calls('frappe.flow.api.resume')
    expect(Object.values(retried.answers)).toEqual([
      JSON.stringify({ skipped: true }),
    ])
    expect(calls('frappe.flow.api.rewind')).toHaveLength(0)
  })

  it('reads a question with odd choices as one it can save', async () => {
    const { setup, agent } = start()
    const odd = { question: 'Who buys?', choices: null }
    flow.runs.push(pauses('ask_follow_up', odd))
    await setup.send('We sell pumps to factories')
    expect(agent.asking.value).toMatchObject({
      question: 'Who buys?',
      choices: [],
      number: 1,
      total: 1,
    })
  })

  it('closes a waiting draft_setup when the card ends, and only then', async () => {
    const { setup, agent } = start()
    flow.runs.push(pauses('draft_setup', { parts: {} }, 'Here is a draft.'))
    await setup.send('We sell pumps to factories')

    agent.settle('channels')
    expect(calls('frappe.flow.api.cancel_pending')).toHaveLength(0)
    agent.settle('describe')
    expect(calls('frappe.flow.api.cancel_pending')).toHaveLength(1)
  })
})

describe('the describe card', { timeout: 20_000 }, () => {
  it('opens with Flow saying what the website read found', async () => {
    const { setup } = await startFresh()
    flow.runs.push(said('I read meridianpumps.in.'))
    mountPiece(setup)

    await until(() => expect(calls('frappe.flow.api.run')).toHaveLength(1))
    expect(calls('frappe.flow.api.run')[0].message).toMatch(
      /^Context: describe-first\. The website read found \{.*\}\. Say what it found/,
    )
    await until(() =>
      expect(linesOf(setup, 'about').at(-1)).toEqual([
        'answer',
        'I read meridianpumps.in.',
      ]),
    )
  })

  it('saves the description to the draft, then sends it, and answers each question after saving it', async () => {
    const { setup } = await startFresh()
    flow.runs.push(said('I read meridianpumps.in.'))
    const root = mountPiece(setup)
    await until(() => expect(calls('frappe.flow.api.run')).toHaveLength(1))
    await until(() => expect(setup.state.typing).toBe(false))

    // typed in the chat box while the card waits: the description
    flow.runs.push(pauses('ask_follow_up', QUESTION, 'Two things.'))
    call.mockClear()
    await setup.send('We sell pumps to factories')
    await until(() => expect(calls('frappe.flow.api.run')).toHaveLength(1))
    expect(calls('crm.api.setup.draft.save_setup_draft')[0]).toEqual({
      description: 'We sell pumps to factories',
      files: [],
      follow_ups: [],
    })
    expect(callIndex('crm.api.setup.draft.save_setup_draft')).toBeLessThan(
      callIndex('frappe.flow.api.run'),
    )
    await until(() => expect(root.textContent).toContain(QUESTION.question))
    expect(root.textContent).toContain('1 of 2')
    // CRM's own Something else, once
    expect(root.textContent.match(/Something else/g)).toHaveLength(1)

    // a choice: saved to the draft first, then Flow drafts, the card approves it and the review list opens
    flow.runs.push(pauses('draft_setup', { parts: {} }, 'Drafted it.'))
    flow.runs.push(said('Here is your CRM, drafted.'))
    flow.drafts = { brand: BRAND_PART }
    call.mockClear()
    buttonOf(root, 'Every order').click()
    // two runs, each read on Flow's 4 s poll
    await vi.waitFor(() => expect(setup.state.open.key).toBe('review'), {
      timeout: 15_000,
    })
    expect(calls('crm.api.setup.draft.save_setup_draft')[0]).toEqual({
      follow_ups: [
        {
          question: QUESTION.question,
          choices: ['Every order', 'Only new customers'],
          answer: 'Every order',
        },
      ],
    })
    expect(callIndex('crm.api.setup.draft.save_setup_draft')).toBeLessThan(
      callIndex('frappe.flow.api.resume'),
    )
    expect(stored.describe).toBe('done')
    // approved, never closed: its tool wrote the draft the review list reads
    expect(calls('frappe.flow.api.cancel_pending')).toHaveLength(0)
    expect(
      Object.values(calls('frappe.flow.api.resume').at(-1).answers),
    ).toEqual(['Approve'])
    expect(setup.draft.data.parts).toEqual({ brand: BRAND_PART })
    expect(linesOf(setup, 'about').slice(-5)).toEqual([
      ['flow', QUESTION.question],
      ['me', 'Every order'],
      ['answer', 'Drafted it.'],
      ['flow', 'Drafting your CRM. Nothing is saved yet.'],
      ['ok', 'Described how you sell'],
    ])
  })

  /* The card with Flow paused on its draft: the description and a draft_setup waiting. */
  async function mountDrafting() {
    const { setup } = await startFresh()
    flow.runs.push(said('I read meridianpumps.in.'))
    const root = mountPiece(setup)
    await until(() => expect(calls('frappe.flow.api.run')).toHaveLength(1))
    await until(() => expect(setup.state.typing).toBe(false))
    flow.runs.push(pauses('draft_setup', { parts: {} }, 'Drafted it.'))
    return { setup, root }
  }

  it('shows a row per drafted step while Flow drafts, and Stop goes step by step', async () => {
    const { setup, root } = await mountDrafting()
    // the approved run never ends: the rows stay working until Stop
    flow.runs.push([{ type: 'run_started' }])
    await setup.send('We sell pumps to factories')
    await until(() => expect(buttonOf(root, 'Stop')).toBeTruthy())
    expect(root.textContent).toContain('Brand')
    expect(root.textContent).toContain('Lead sources')

    buttonOf(root, 'Stop').click()
    await until(() => expect(setup.state.open.key).toBe('channels'))
    expect(calls('frappe.flow.api.abort')).toHaveLength(1)
    expect(stored.describe).toBe('skipped')
  })

  it('says so when the draft fails, with Try again and step by step', async () => {
    const { setup, root } = await mountDrafting()
    // the run ends with no part written
    flow.runs.push(said('Something went wrong.'))
    await setup.send('We sell pumps to factories')
    // the approved run is read on Flow's 4 s poll
    await vi.waitFor(() => expect(buttonOf(root, 'Try again')).toBeTruthy(), {
      timeout: 15_000,
    })
    expect(root.textContent).toContain('I could not draft your CRM just now.')
    expect(setup.state.open.key).toBe('describe')

    buttonOf(root, 'Go step by step instead').click()
    await until(() => expect(setup.state.open.key).toBe('channels'))
  })

  it('opens the review list after a reload once the draft has parts, and Channels without', () => {
    const steps = { ...DESCRIBING, describe: 'done' }
    // the cached draft draws the first frame; the fresh one is the same
    savedDraft = draft.data = { parts: { brand: BRAND_PART } }
    expect(start(steps).setup.state.open.key).toBe('review')
    savedDraft = draft.data = { parts: {} }
    expect(start(steps).setup.state.open.key).toBe('channels')
    // the step-by-step path never opens it
    savedDraft = draft.data = { parts: { brand: BRAND_PART } }
    const skipped = { ...DESCRIBING, describe: 'skipped' }
    expect(start(skipped).setup.state.open.key).toBe('channels')
  })

  it("says CRM's line after a reload, with no second opening turn", async () => {
    const { setup } = start()
    mountPiece(setup)
    await until(() =>
      expect(linesOf(setup, 'about').at(-1)[1]).toMatch(
        /^Tell me how you sell/,
      ),
    )
    expect(calls('frappe.flow.api.run')).toHaveLength(0)
  })

  it('opens the card again after a reload when nothing waits on it', async () => {
    savedDraft = { description: 'We sell pumps to factories', follow_ups: [] }
    const { setup } = start()
    const root = mountPiece(setup)
    await until(() =>
      expect(root.querySelector('textarea')?.value).toBe(
        'We sell pumps to factories',
      ),
    )
    expect(setup.state.open.key).toBe('describe')
    expect(stored.describe).toBeUndefined()
  })

  it('goes step by step: the step is skipped and Channels opens', async () => {
    const { setup } = await startFresh()
    flow.runs.push(said('I read meridianpumps.in.'))
    const root = mountPiece(setup)
    await until(() => expect(calls('frappe.flow.api.run')).toHaveLength(1))
    await until(() => expect(setup.state.typing).toBe(false))

    buttonOf(root, 'Go step by step instead').click()
    await until(() => expect(setup.state.open.key).toBe('channels'))
    expect(stored.describe).toBe('skipped')
    expect(linesOf(setup, 'about').at(-1)).toEqual(['ok', 'Step by step'])
  })
})

describe(
  'the describe card, when Flow goes off script',
  { timeout: 20_000 },
  () => {
    const DOES_NOT_FIT = "That doesn't fit this step. Use the piece below."
    const quiet = [
      { type: 'run_started' },
      { type: 'run_ended', reason: 'completed' },
    ]

    it("says CRM's line when Flow opens with nothing to say", async () => {
      const { setup } = await startFresh()
      flow.runs.push(quiet)
      mountPiece(setup)
      await until(() => expect(calls('frappe.flow.api.run')).toHaveLength(1))
      await until(() =>
        expect(linesOf(setup, 'about').at(-1)?.[1]).toMatch(
          /^Tell me how you sell/,
        ),
      )
      expect(linesOf(setup, 'about').map(([, text]) => text)).not.toContain(
        DOES_NOT_FIT,
      )
    })

    it('says no "doesn\'t fit" line when Flow answers the description with nothing', async () => {
      const { setup } = start()
      flow.runs.push(quiet)
      await setup.send('We sell pumps to factories')
      expect(linesOf(setup, 'about').at(-1)).toEqual([
        'me',
        'We sell pumps to factories',
      ])
    })

    it('closes a question Flow asked before the description, and sends the description as a message', async () => {
      const { setup } = await startFresh()
      flow.runs.push(
        pauses('ask_follow_up', QUESTION, 'I read meridianpumps.in.'),
      )
      mountPiece(setup)
      await until(() =>
        expect(linesOf(setup, 'about').at(-1)).toEqual([
          'answer',
          'I read meridianpumps.in.',
        ]),
      )
      await until(() => expect(setup.state.typing).toBe(false))

      flow.runs.push(said('Thanks, drafting now.'))
      call.mockClear()
      await setup.send('We sell pumps to factories')
      await until(() => expect(calls('frappe.flow.api.run')).toHaveLength(1))
      expect(calls('frappe.flow.api.cancel_pending')).toHaveLength(1)
      expect(calls('frappe.flow.api.resume')).toHaveLength(0)
      expect(calls('frappe.flow.api.run')[0].message).toBe(
        'We sell pumps to factories',
      )
    })

    it('saves a long question and answer cut to what the draft keeps', async () => {
      const { setup } = start()
      const root = mountPiece(setup)
      await until(() => expect(root.querySelector('textarea')).toBeTruthy())
      const long = { ...QUESTION, question: `${'Why '.repeat(100)}?` }
      flow.runs.push(pauses('ask_follow_up', long))
      await setup.send('We sell pumps to factories')
      await until(() => expect(buttonOf(root, 'Something else')).toBeTruthy())

      flow.runs.push(pauses('draft_setup', { parts: {} }))
      call.mockClear()
      await setup.send('x'.repeat(1200))
      await until(() =>
        expect(calls('crm.api.setup.draft.save_setup_draft')).toHaveLength(1),
      )
      const [saved] = calls('crm.api.setup.draft.save_setup_draft')[0]
        .follow_ups
      expect(saved.question).toHaveLength(300)
      expect(saved.answer).toHaveLength(1000)
    })
  },
)

describe(
  'the description sent again after a reload',
  { timeout: 20_000 },
  () => {
    const ANSWERED = [
      { question: 'Who buys?', choices: ['Factories'], answer: 'Factories' },
    ]

    async function mountStored() {
      savedDraft = {
        description: 'We sell pumps to factories',
        follow_ups: ANSWERED,
      }
      const { setup } = start()
      const root = mountPiece(setup)
      await until(() =>
        expect(root.querySelector('textarea')?.value).toBe(
          'We sell pumps to factories',
        ),
      )
      flow.runs.push(said('Thanks.'))
      call.mockClear()
      return { setup, root }
    }

    it('keeps the answers given for it', async () => {
      const { root } = await mountStored()
      buttonOf(root, 'Continue').click()
      await until(() => expect(calls('frappe.flow.api.run')).toHaveLength(1))
      expect(calls('crm.api.setup.draft.save_setup_draft')[0]).toEqual({
        description: 'We sell pumps to factories',
        files: [],
      })
      expect(savedDraft.follow_ups).toEqual(ANSWERED)
    })

    it('drops them once the description changes', async () => {
      const { root } = await mountStored()
      const box = root.querySelector('textarea')
      box.value = 'We sell pumps and valves to factories'
      box.dispatchEvent(new Event('input'))
      await nextTick()
      buttonOf(root, 'Continue').click()
      await until(() => expect(calls('frappe.flow.api.run')).toHaveLength(1))
      expect(calls('crm.api.setup.draft.save_setup_draft')[0]).toMatchObject({
        follow_ups: [],
      })
    })
  },
)

describe('after a reload in another browser', () => {
  const DRAFT = {
    description: 'We sell pumps to factories',
    follow_ups: [
      { question: 'Who buys?', choices: ['Factories'], answer: 'Factories' },
      { question: 'Credit check?', choices: [], skipped: true },
    ],
  }

  it('draws the description and the answered questions from the stored draft', async () => {
    savedDraft = DRAFT
    const { setup } = start()
    await until(() => expect(draft.reload).toHaveBeenCalled())
    await nextTick()
    expect(linesOf(setup, 'about')).toEqual([
      ['me', 'We sell pumps to factories'],
      ['flow', 'Who buys?'],
      ['me', 'Factories'],
      ['flow', 'Credit check?'],
      ['me', 'Skip this one'],
      ['flow', "Welcome back. Let's carry on where you left off."],
    ])
  })

  it('puts them between the question and the result line once the card is done', async () => {
    savedDraft = DRAFT
    const { setup } = start({ ...DESCRIBING, describe: 'done' })
    await until(() => expect(draft.reload).toHaveBeenCalled())
    await nextTick()
    const lines = linesOf(setup, 'about')
    expect(lines[0]).toEqual(['flow', 'How do you sell?'])
    expect(lines.slice(1, 6).map(([, text]) => text)).toEqual([
      'We sell pumps to factories',
      'Who buys?',
      'Factories',
      'Credit check?',
      'Skip this one',
    ])
    expect(lines[6]).toEqual(['ok', 'Described how you sell'])
  })

  it('draws nothing past Channels or after Step by step', async () => {
    savedDraft = DRAFT
    start({ ...DESCRIBING, describe: 'skipped' })
    await nextTick()
    expect(draft.reload).not.toHaveBeenCalled()
  })
})
