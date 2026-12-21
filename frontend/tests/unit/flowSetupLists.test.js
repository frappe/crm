import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createApp, effectScope, h, nextTick, reactive } from 'vue'

// set_step echoes the stored statuses back, as the server does
let stored = {}
const call = vi.fn((method, args) => {
  if (method === 'crm.api.setup.set_step') {
    stored = { ...stored, [args.step]: args.status }
    return Promise.resolve({ setup_steps: stored })
  }
  if (method === 'crm.api.setup.save_choice_list')
    return Promise.resolve({ rows: SOURCES, moved: [] })
  return Promise.resolve({ setup_steps: stored })
})
const status = reactive({
  data: null,
  reload: vi.fn(),
  setData: (update) => (status.data = update(status.data)),
})
// renders its attributes, so tests read labels off the DOM and click buttons
const stub = (tag) => ({
  inheritAttrs: false,
  setup:
    (_, { attrs, slots }) =>
    () =>
      h(tag, attrs, slots.default?.()),
})

vi.mock('frappe-ui', () => ({
  call: (...args) => call(...args),
  createResource: () => status,
  getCachedResource: () => status,
  toast: { error: vi.fn() },
  Button: stub('button'),
  TextInput: stub('input'),
  Tooltip: stub('span'),
}))
vi.mock('@/utils', () => ({ parseColor: (color) => `text-${color}` }))
vi.mock('@/stores/statuses', () => ({
  statusesStore: () => ({ leadStatuses: { reload: vi.fn() } }),
}))
vi.mock('@/components/ContextMenu/ActionContextMenu.vue', () => ({
  default: {
    setup:
      (_, { slots }) =>
      () =>
        h('div', slots.default?.()),
  },
}))

const { createFlowSetup } = await import('@/components/FlowSetup/flowSetup')
const { NEXT, getSection } = await import('@/components/FlowSetup/steps')
const { getPieceState } = await import('@/components/FlowSetup/setupAgent')
const { getChannelsLine, getListChips, getLocks, getSavedList } = await import(
  '@/components/FlowSetup/pieces/lists'
)
const { newChip } = await import('@/components/FlowSetup/pieces/choiceList')
const { default: ListPiece } = await import(
  '@/components/FlowSetup/pieces/ListPiece.vue'
)

const ALL_DONE = Object.fromEntries(
  [
    'sample_data',
    'website',
    'channels',
    'email',
    'form',
    'import',
    'team',
    'owners',
  ].map((key) => [key, 'done']),
)
const LEAD_STATUSES = [
  { name: 'New', type: 'Open', color: 'gray', records: 4 },
  { name: 'Contacted', type: 'Ongoing', color: 'orange', records: 2 },
  { name: 'Qualified', type: 'Won', color: 'green', records: 1 },
  { name: 'Converted', type: 'Won', color: 'teal', records: 0 },
  { name: 'Junk', type: 'Lost', color: 'purple', records: 0 },
]
const SOURCES = [
  {
    name: 'Email',
    records: 3,
    locked: 'Email intake sets it, so it stays',
    fixed: true,
  },
  {
    name: 'Cold Calling',
    records: 2,
    locked: 'Used by 2 leads, rename it instead',
    fixed: false,
  },
  { name: 'Walk In', records: 0, locked: null, fixed: false },
]

let scope
function start(steps = ALL_DONE, data = {}) {
  stored = { ...steps }
  status.data = {
    setup_mode: 'flow',
    setup_steps: steps,
    deal_stages: [],
    lead_statuses: LEAD_STATUSES,
    lead_sources: SOURCES,
    lost_reasons: [],
    ...data,
  }
  scope = effectScope()
  return scope.run(() => createFlowSetup({ onGuided: vi.fn() }))
}

const pill = (key) => NEXT.find((item) => item.key === key)
const okLines = (setup) =>
  setup.state.messages.filter((m) => m.kind === 'ok' && m.text)

beforeEach(() => {
  call.mockClear()
  localStorage.clear()
})
afterEach(() => scope?.stop())

describe('Ready offers the lists', () => {
  it('as four pills after Deal stages', () => {
    expect(NEXT.map((item) => item.label())).toEqual([
      'Deal stages',
      'Lead statuses',
      'Lead sources',
      'Lost reasons',
    ])
  })

  it('opens a list from its pill, and Not now goes back to Ready', () => {
    const setup = start()
    pill('lead_sources').open(setup)
    expect(setup.state.open).toMatchObject({
      key: 'lead_sources',
      change: true,
    })
    setup.cancelChange('Not now')
    expect(setup.state.open.key).toBe('ready')
    expect(setup.isDone('lists')).toBe(false)
  })

  it('stores an applied list, opens Ready again, and its pill goes', async () => {
    const setup = start()
    pill('lead_statuses').open(setup)
    await setup.finishPiece('lead_statuses', { line: 'Lead statuses applied' })
    expect(call).toHaveBeenCalledWith('crm.api.setup.set_step', {
      step: 'lead_statuses',
      status: 'done',
    })
    expect(setup.state.open.key).toBe('ready')
    expect(setup.isDone('lists')).toBe(true)
    expect(pill('lead_statuses').isDone(setup)).toBe(true)
    expect(pill('lead_sources').isDone(setup)).toBe(false)
  })

  it('says "Back to the end of setup." once, however many lists are applied', async () => {
    const setup = start()
    for (const key of ['lead_statuses', 'lead_sources']) {
      pill(key).open(setup)
      await setup.finishPiece(key, { line: `${key} applied` })
    }
    const back = setup.state.messages.filter(
      (m) => m.text === 'Back to the end of setup.',
    )
    expect(back).toHaveLength(1)
  })

  it('folds into one Lists row that sums up what was applied', () => {
    const row = getSection('lists')
    const steps = { lead_statuses: 'done', lead_sources: 'done' }
    const data = { lead_statuses: LEAD_STATUSES, lead_sources: SOURCES }
    expect(row.summary(data, steps)).toBe('5 lead statuses · 3 lead sources')
  })

  it('after a reload, gives each applied list its line, so each can be changed', () => {
    const setup = start({ ...ALL_DONE, lead_sources: 'done' })
    const lists = okLines(setup).filter((m) => m.section === 'lists')
    expect(lists.map((m) => [m.piece, m.text])).toEqual([
      ['lead_sources', '3 lead sources'],
    ])
    expect(setup.getSubStepAction('lead_sources')).toBe('change')
    expect(setup.getSubStepAction('lead_statuses')).toBeNull()
  })

  it('tells Flow the rows the open list holds, not the saved closed ones', () => {
    const preview = {
      lists: {
        lost_reasons: [
          { label: 'Price too high' },
          { label: 'Other' },
          { label: 'Lost', closed: true },
        ],
      },
    }
    expect(getPieceState('lost_reasons', preview)).toEqual({
      lost_reasons: ['Price too high', 'Other'],
    })
  })
})

describe('List drafts', () => {
  const statuses = getSavedList(
    { lead_statuses: LEAD_STATUSES },
    'lead_statuses',
  )
  const sources = getSavedList({ lead_sources: SOURCES }, 'lead_sources')

  it('splits lead statuses: the Won and Lost ones end the list', () => {
    expect(statuses.open.map((row) => row.name)).toEqual(['New', 'Contacted'])
    expect(statuses.closed.map((row) => row.name)).toEqual([
      'Qualified',
      'Converted',
      'Junk',
    ])
    expect(sources.closed).toEqual([])
  })

  it('locks the rows the server says cannot go', () => {
    expect(getLocks(sources.open)).toEqual({
      Email: { reason: 'Email intake sets it, so it stays', fixed: true },
      'Cold Calling': {
        reason: 'Used by 2 leads, rename it instead',
        fixed: false,
      },
    })
  })

  it('leaves out end statuses a fill names', () => {
    const chips = getListChips(['qualified', 'Site visit', 'New'], statuses)
    expect(chips.map((chip) => [chip.name, chip.label])).toEqual([
      [null, 'Site visit'],
      ['New', 'New'],
    ])
  })

  it('brings back locked rows a fill leaves out, keeping their ids', () => {
    const shown = [
      newChip('Email', 'Email'),
      newChip('Calls', 'Cold Calling'),
      newChip('Walk In', 'Walk In'),
    ]
    const chips = getListChips(['Referral', 'Walk In'], sources, shown)
    expect(chips.map((chip) => [chip.name, chip.label])).toEqual([
      [null, 'Referral'],
      ['Walk In', 'Walk In'],
      ['Email', 'Email'],
      ['Cold Calling', 'Calls'],
    ])
    expect(chips[2].id).toBe(shown[0].id)
    expect(chips[3].id).toBe(shown[1].id)
  })

  it('names the lead channels picked under Leads', () => {
    expect(
      getChannelsLine({ email: 'done', form: 'done', import: 'off' }),
    ).toBe('email, a website form')
    expect(getChannelsLine({})).toBe('')
  })
})

describe('the list piece', () => {
  let app
  let root

  function mountPiece(key, steps = ALL_DONE) {
    const setup = {
      status,
      state: reactive({ steps, open: { key, change: true, prefill: null } }),
      setupPreview: reactive({ brand: { name: 'Sunfield Solar' }, lists: {} }),
      draftPiece: vi.fn(() => Promise.resolve(true)),
      finishPiece: vi.fn(() => Promise.resolve(true)),
      cancelChange: vi.fn(),
    }
    status.data = {
      lead_statuses: LEAD_STATUSES,
      lead_sources: SOURCES,
      lost_reasons: [],
    }
    root = document.createElement('div')
    app = createApp(ListPiece)
    app.config.globalProperties.__ = __
    app.provide('flowSetup', setup)
    app.mount(root)
    return setup
  }

  const labels = () =>
    [...root.querySelectorAll('[role="listitem"] input')].map((input) =>
      input.getAttribute('model-value'),
    )
  const button = (label) => root.querySelector(`button[label="${label}"]`)

  afterEach(() => app?.unmount())

  it('shows the end statuses on fixed rows, not as list rows', () => {
    mountPiece('lead_statuses')
    expect(labels()).toEqual(['New', 'Contacted'])
    expect(root.textContent).toContain('Qualifies as')
    expect(root.textContent).toContain('Drops as')
    expect(root.textContent).toContain('Converted')
  })

  it('asks Flow for a draft from the website and the lead channels', () => {
    const setup = mountPiece('lead_sources')
    expect(setup.draftPiece).toHaveBeenCalledWith(
      'lead_sources',
      expect.stringContaining(
        'Sunfield Solar, in the lead sources piece: where its leads come from. Leads reach us by email, a website form, a spreadsheet import.',
      ),
    )
  })

  it("takes Flow's fill with the locked rows kept, and saves by the list's key", async () => {
    const setup = mountPiece('lead_sources')
    setup.state.open.prefill = { lead_sources: ['Referral', 'Walk In'] }
    await nextTick()
    expect(labels()).toEqual(['Referral', 'Walk In', 'Email', 'Cold Calling'])
    expect(
      setup.setupPreview.lists.lead_sources.map((row) => row.label),
    ).toEqual(labels())

    button('Apply lead sources').click()
    await vi.waitFor(() => expect(setup.finishPiece).toHaveBeenCalled())
    expect(call).toHaveBeenCalledWith('crm.api.setup.save_choice_list', {
      choice_list: 'lead_sources',
      rows: [
        { label: 'Referral' },
        { label: 'Walk In', name: 'Walk In' },
        { label: 'Email', name: 'Email' },
        { label: 'Cold Calling', name: 'Cold Calling' },
      ],
    })
    expect(setup.finishPiece).toHaveBeenCalledWith('lead_sources', {
      line: 'Lead sources applied · 3 lead sources',
    })
  })
})
