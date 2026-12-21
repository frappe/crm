import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { effectScope, reactive } from 'vue'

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

vi.mock('frappe-ui', () => ({
  call: (...args) => call(...args),
  createResource: () => status,
  getCachedResource: () => status,
  toast: { error: vi.fn() },
}))

const { createFlowSetup } = await import('@/components/FlowSetup/flowSetup')
const { NEXT, getNextPieceKey, getSection } = await import(
  '@/components/FlowSetup/steps'
)
const {
  getBoard,
  getMoves,
  getSavedStages,
  getStageChips: getChipsFromLabels,
  getStageColors: getChipColors,
} = await import('@/components/FlowSetup/pieces/stages')
const {
  getMovedChips,
  getRowsToSave: getStagesToSave,
  getSavedChips,
  isSameDraft,
  newChip,
} = await import('@/components/FlowSetup/pieces/choiceList')
const { getPieceState } = await import('@/components/FlowSetup/setupAgent')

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
const DEAL_STAGES = [
  { name: 'Qualification', type: 'Open', color: 'gray', deals: 2 },
  { name: 'Demo', type: 'Ongoing', color: 'orange', deals: 3 },
  { name: 'Proposal', type: 'Ongoing', color: 'blue', deals: 0 },
  { name: 'Won', type: 'Won', color: 'green', deals: 1 },
  { name: 'Lost', type: 'Lost', color: 'red', deals: 0 },
]

let scope
function start(steps = ALL_DONE, data = {}) {
  stored = { ...steps }
  status.data = {
    setup_mode: 'flow',
    setup_steps: steps,
    deal_stages: DEAL_STAGES,
    currency: null,
    ...data,
  }
  scope = effectScope()
  return scope.run(() => createFlowSetup({ onGuided: vi.fn() }))
}

const pill = NEXT.find((item) => item.key === 'pipeline')
const lines = (setup, kind) =>
  setup.state.messages.filter((m) => m.kind === kind).map((m) => m.text)

beforeEach(() => {
  call.mockClear()
  localStorage.clear()
})
afterEach(() => scope?.stop())

describe('Deal stages from Ready', () => {
  it('is not a setup step: Ready comes once the steps are done', () => {
    expect(getNextPieceKey(ALL_DONE)).toBe('ready')
  })

  it('opens from its pill, and Not now goes back to Ready', () => {
    const setup = start()
    expect(setup.state.open.key).toBe('ready')
    expect(pill.isDone(setup)).toBe(false)

    pill.open(setup)
    expect(setup.state.open).toMatchObject({ key: 'pipeline', change: true })
    expect(setup.setupPreview.region).toBe('deals')
    expect(setup.setupPreview.wide).toBe(true)
    expect(lines(setup, 'flow').at(-1)).toMatch(/^Deal stages are the steps/)

    setup.cancelChange('Not now')
    expect(lines(setup, 'me').at(-1)).toBe('Not now')
    expect(setup.state.open.key).toBe('ready')
    expect(setup.state.steps.pipeline).toBeUndefined()
  })

  it('is stored once applied, folds to a row, and Ready shows the stages on a deal', async () => {
    const setup = start()
    expect(setup.setupPreview.region).toBe('ready')
    pill.open(setup)
    await setup.finishPiece('pipeline', { line: 'Pipeline applied' })

    expect(call).toHaveBeenCalledWith('crm.api.setup.set_step', {
      step: 'pipeline',
      status: 'done',
    })
    expect(setup.state.open.key).toBe('ready')
    expect(setup.setupPreview.region).toBe('status')
    expect(setup.isDone('pipeline')).toBe(true)
    expect(pill.isDone(setup)).toBe(true)
  })

  it('reopens on Change once applied, and folds again after a reload', () => {
    const setup = start({ ...ALL_DONE, pipeline: 'done' })
    // a result line for each piece answered: samples, website, channels, the 3 lead channels,
    // team, owners, pipeline
    expect(lines(setup, 'ok')).toHaveLength(9)
    expect(lines(setup, 'ok').at(-1)).toMatch(/deal stages/)
    expect(setup.setupPreview.region).toBe('status')
    setup.startChange('pipeline')
    expect(setup.state.open).toMatchObject({ key: 'pipeline', change: true })
    expect(lines(setup, 'flow').at(-1)).toBe('Changing your deal stages.')
  })

  it('counts Won and Lost in its row, with the currency once set', () => {
    const row = getSection('pipeline')
    expect(row.summary({ deal_stages: DEAL_STAGES })).toBe('5 deal stages')
    expect(row.summary({ deal_stages: DEAL_STAGES, currency: 'INR' }, {})).toBe(
      '5 deal stages · INR',
    )
  })

  it('seeds the preview board from the saved stages', () => {
    const setup = start()
    expect(setup.setupPreview.stages.map((stage) => stage.label)).toEqual(
      DEAL_STAGES.map((stage) => stage.name),
    )
  })
})

describe('Flow drafts the deal stages', () => {
  it('sends the request as a hidden turn and shows the reply', async () => {
    const setup = start()
    pill.open(setup)
    setup.answer = vi.fn(async () => ({ text: 'Drafted for a dental clinic.' }))
    const before = setup.state.messages.length

    expect(await setup.draftPiece('pipeline', 'Draft deal stages')).toBe(true)
    expect(setup.answer).toHaveBeenCalledWith('Draft deal stages', {
      step: 'pipeline',
      preview: setup.setupPreview,
    })
    const added = setup.state.messages.slice(before)
    expect(added.map((m) => [m.kind, m.text])).toEqual([
      ['answer', 'Drafted for a dental clinic.'],
    ])
    expect(setup.state.typing).toBe(false)
  })

  it("says CRM's line when Flow only filled the piece", async () => {
    const setup = start()
    pill.open(setup)
    setup.answer = vi.fn(async () => ({ text: '', lines: ['Filled below.'] }))
    await setup.draftPiece('pipeline', 'Draft')
    expect(lines(setup, 'flow').at(-1)).toBe('Filled below.')
  })

  it('leaves the piece as it is when Flow fails, and never shows the AI-failure state', async () => {
    const setup = start()
    pill.open(setup)
    setup.answer = vi.fn(async () => {
      throw new Error('down')
    })
    expect(await setup.draftPiece('pipeline', 'Draft')).toBe(false)
    expect(setup.state.down).toBe(false)
    expect(setup.state.open.key).toBe('pipeline')
  })

  it('drafts only the open piece, and not while Flow is busy', async () => {
    const setup = start()
    setup.answer = vi.fn()
    expect(await setup.draftPiece('pipeline', 'Draft')).toBe(false)
    pill.open(setup)
    setup.state.typing = true
    expect(await setup.draftPiece('pipeline', 'Draft')).toBe(false)
    expect(setup.answer).not.toHaveBeenCalled()
  })

  it('tells Flow the stages the piece holds', () => {
    const preview = {
      stages: [
        { label: 'Lead in' },
        { label: 'Demo' },
        { label: 'Won', closed: true },
      ],
    }
    expect(getPieceState('pipeline', preview)).toEqual({
      deal_stages: ['Lead in', 'Demo'],
    })
  })
})

describe('Deal stage drafts', () => {
  const saved = getSavedStages({ deal_stages: DEAL_STAGES })
  const chips = (...labels) =>
    labels.map((label) =>
      saved.open.some((stage) => stage.name === label)
        ? newChip(label, label)
        : newChip(label),
    )

  it('splits the saved stages: Won and Lost end the pipeline', () => {
    expect(saved.open.map((stage) => stage.name)).toEqual([
      'Qualification',
      'Demo',
      'Proposal',
    ])
    expect(saved.closed.map((stage) => stage.name)).toEqual(['Won', 'Lost'])
  })

  it('keeps a saved stage for a label Flow or the user typed with its name', () => {
    const list = getChipsFromLabels(
      ['demo', ' New one ', '', 'Proposal'],
      saved.open,
    )
    expect(list.map((chip) => [chip.name, chip.label])).toEqual([
      ['Demo', 'demo'],
      [null, 'New one'],
      ['Proposal', 'Proposal'],
    ])
    const closing = ['Won', 'Closed Won', 'closed-lost', 'Close Lost', 'Lost']
    expect(getChipsFromLabels([...closing, 'Won over'], saved.open)).toEqual([
      expect.objectContaining({ label: 'Won over' }),
    ])
  })

  it('keeps the rows a fill does not change: same ids, so nothing remounts', () => {
    const shown = chips('Qualification', 'Demo', 'Pitch')
    const same = getChipsFromLabels(
      ['Qualification', 'Demo', 'Pitch'],
      saved.open,
      shown,
    )
    expect(same.map((chip) => chip.id)).toEqual(shown.map((chip) => chip.id))
    expect(isSameDraft(same, shown)).toBe(true)

    const next = getChipsFromLabels(
      ['pitch', 'Proposal', 'Demo'],
      saved.open,
      shown,
    )
    expect(next.map((chip) => [chip.id, chip.name, chip.label])).toEqual([
      [shown[2].id, null, 'pitch'],
      [expect.any(Number), 'Proposal', 'Proposal'],
      [shown[1].id, 'Demo', 'Demo'],
    ])
    expect(shown.map((chip) => chip.id)).not.toContain(next[1].id)
  })

  it("never gives a kept row's stage to another label", () => {
    const shown = [newChip('Pitch', 'Demo')]
    const filled = getChipsFromLabels(['Demo', 'Pitch'], saved.open, shown)
    expect(filled.map((chip) => [chip.name, chip.label])).toEqual([
      [null, 'Demo'],
      ['Demo', 'Pitch'],
    ])
  })

  it("moves a removed stage's deals to the kept stage before it", () => {
    expect(getMoves(chips('Qualification', 'Proposal'), saved.open)).toEqual([
      { status: 'Demo', to: 'Qualification', deals: 3 },
    ])
  })

  it('moves back to the new first stage when no kept stage is before it', () => {
    expect(getMoves(chips('Lead in', 'Proposal'), saved.open)).toEqual([
      { status: 'Qualification', to: 'Lead in', deals: 2 },
      { status: 'Demo', to: 'Lead in', deals: 3 },
    ])
  })

  it('moves to the first kept stage when a kept stage still has the new first name', () => {
    const list = [newChip('Proposal'), newChip('Pitch', 'Proposal')]
    expect(getMoves(list, saved.open)).toEqual([
      { status: 'Qualification', to: 'Pitch', deals: 2 },
      { status: 'Demo', to: 'Pitch', deals: 3 },
    ])
  })

  it('moves to the first stage when every stage is new', () => {
    expect(getMoves(chips('Lead in', 'Pitch'), saved.open)).toEqual([
      { status: 'Qualification', to: 'Lead in', deals: 2 },
      { status: 'Demo', to: 'Lead in', deals: 3 },
    ])
  })

  it('moves nothing for an empty stage, or one typed again', () => {
    expect(getMoves(chips('Qualification', 'Demo'), saved.open)).toEqual([])
    expect(
      getMoves([...chips('Qualification'), newChip('DEMO')], saved.open),
    ).toEqual([])
  })

  it('draws the board with saved colors, free ones for new stages, and moved deals', () => {
    const board = getBoard(chips('Lead in', 'Demo', 'Pitch'), saved)
    expect(
      board.map(({ label, color, deals, closed }) => [
        label,
        color,
        deals,
        Boolean(closed),
      ]),
    ).toEqual([
      ['Lead in', 'gray', 2, false],
      ['Demo', 'orange', 3, false],
      ['Pitch', 'blue', 0, false],
      ['Won', 'green', 1, true],
      ['Lost', 'red', 0, true],
    ])
  })

  it('gives an added row the next free colour before it has a name, as the board does once named', () => {
    const list = [...chips('Qualification', 'Demo'), newChip()]
    const colors = getChipColors(list, saved.open)
    expect(list.map((chip) => colors.get(chip.id))).toEqual([
      'gray',
      'orange',
      'blue',
    ])
    list[2].label = 'Pitch'
    expect(getBoard(list, saved)[2]).toMatchObject({
      label: 'Pitch',
      color: 'blue',
    })
  })

  it('moves a row up or down, and nowhere past either end', () => {
    const list = chips('Qualification', 'Demo', 'Proposal')
    const labels = (moved) => moved.map((chip) => chip.label)
    expect(labels(getMovedChips(list, 2, 0))).toEqual([
      'Proposal',
      'Qualification',
      'Demo',
    ])
    expect(labels(getMovedChips(list, 0, 1))).toEqual([
      'Demo',
      'Qualification',
      'Proposal',
    ])
    expect(getMovedChips(list, 0, -1)).toBeNull()
    expect(getMovedChips(list, 2, 3)).toBeNull()
    expect(getMovedChips(list, 1, 1)).toBeNull()
    expect(labels(list)).toEqual(['Qualification', 'Demo', 'Proposal'])
  })

  it('saves the named stages with their names, and drops empty ones', () => {
    const list = [...chips('Demo', 'Pitch'), newChip('  ')]
    list[0].label = 'Demo call'
    expect(getStagesToSave(list)).toEqual([
      { label: 'Demo call', name: 'Demo' },
      { label: 'Pitch' },
    ])
  })

  it('tells an edited draft from the saved one', () => {
    const base = getSavedChips(saved.open)
    expect(isSameDraft(getSavedChips(saved.open), base)).toBe(true)
    expect(isSameDraft([...base].reverse(), base)).toBe(false)
  })
})
