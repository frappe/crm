import fs from 'node:fs'
import path from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createApp, effectScope, h, nextTick, reactive } from 'vue'

/*
 * The step contract (FlowSetup/README.md): every file in FlowSetup/steps runs
 * through the same checks, so a new step is tested the moment it exists.
 */

// set_step echoes the stored statuses back, as the server does
let stored = {}
// the stored describe-first draft: save_setup_draft replaces each part given, null removes it
const draftResource = reactive({
  data: null,
  reload: vi.fn(async () => draftResource.data),
  setData: (data) => (draftResource.data = data),
})
const call = vi.fn((method, args) => {
  if (method === 'crm.api.setup.draft.save_setup_draft') {
    const parts = { ...draftResource.data?.parts, ...args.parts }
    for (const [name, part] of Object.entries(parts))
      if (part === null) delete parts[name]
    return Promise.resolve({ ...draftResource.data, parts })
  }
  if (method === 'crm.api.setup.set_step')
    stored = { ...stored, [args.step]: args.status }
  return Promise.resolve({ setup_steps: stored })
})
const status = reactive({
  data: null,
  reload: vi.fn(),
  setData: (update) => (status.data = update(status.data)),
})
// renders its attributes, so the test reads a button's variant off the DOM
const stub = (tag) => ({
  inheritAttrs: false,
  setup:
    (_, { attrs, slots }) =>
    () =>
      h(tag, attrs, slots.default?.()),
})

vi.mock('frappe-ui', () => ({
  call: (...args) => call(...args),
  createResource: ({ url } = {}) =>
    url?.endsWith('get_setup_draft') ? draftResource : status,
  getCachedResource: () => status,
  toast: { error: vi.fn() },
  Button: stub('button'),
}))
vi.mock('@/composables/homeWidget', () => ({ refreshHome: vi.fn() }))

const { createFlowSetup } = await import('@/components/FlowSetup/flowSetup')
const {
  DRAFT_STEPS,
  PIECES,
  SECTIONS,
  getResultLine,
  getScene,
  getStoredPart: getDraftPart,
  isSectionDone,
  isSubStep,
} = await import('@/components/FlowSetup/steps')
const { getReviewRows } = await import(
  '@/components/FlowSetup/pieces/review/reviewRows'
)
const { REGIONS } = await import('@/components/FlowSetup/preview/previewCamera')
const { RECORDS, getRecordScene, getSceneFields } = await import(
  '@/components/FlowSetup/preview/previewRecord'
)
const { LISTS } = await import('@/components/FlowSetup/pieces/lists')
const { useStep } = await import('@/components/FlowSetup/useStep')
const { default: PieceActions } = await import(
  '@/components/FlowSetup/pieces/PieceActions.vue'
)

const ROOT = path.resolve(import.meta.dirname, '../..')
const FLOW_SETUP = path.join(ROOT, 'src/components/FlowSetup')
const SERVER_STEPS = path.resolve(ROOT, '../crm/api/setup/steps.py')
const SERVER_DRAFT = path.resolve(ROOT, '../crm/api/setup/setup_draft.py')

// what get_setup_status holds once every step is set up
const SAVED = {
  setup_mode: 'flow',
  sample_data: 'ready',
  sample_records: { leads: 12, deals: 7 },
  brand: { brand_name: 'Greenfield' },
  email_accounts: [{ email_id: 'sales@greenfield.in', enable_incoming: 1 }],
  forms: [{ name: 'contact-us', route: 'contact-us', doc_type: 'CRM Lead' }],
  invitations: [
    { name: 'inv-1', email: 'ravi@greenfield.in', role: 'Sales User' },
  ],
  lead_owner_rules: [{ name: 'New leads', users: ['ravi@greenfield.in'] }],
  deal_stages: [{ name: 'Qualification' }, { name: 'Won' }, { name: 'Lost' }],
  currency: 'INR',
  lead_statuses: [{ name: 'New' }, { name: 'Qualified' }],
  lead_sources: [{ name: 'Email' }],
  lost_reasons: [{ name: 'Price' }],
}

// the preview's drafts before any piece writes them (flowSetup's setupPreview)
const EMPTY_PREVIEW = {
  brand: { name: '' },
  channels: [],
  form: { title: '', fields: [] },
  invites: [],
  owners: { mode: '', users: [] },
  stages: [],
  lists: {},
}

const STEPS = PIECES.filter((step) => step.kind !== 'end')

// a stored draft part each (get_setup_draft's `parts`), with Flow's guesses
const PARTS = {
  brand: {
    values: {
      brand_name: 'Greenfield',
      brand_logo: '/files/greenfield.png',
      favicon: '/files/greenfield-icon.png',
    },
    guesses: ['brand_name', 'brand_logo'],
    edited: false,
  },
  lead_channels: {
    values: { channels: ['email', 'form'] },
    guesses: ['channels'],
    edited: false,
  },
  website_form: {
    values: { title: 'Enquire now', fields: ['Phone', 'Organization'] },
    guesses: ['title', 'fields'],
    edited: false,
  },
  team_invites: {
    values: { invites: [{ email: 'ravi@greenfield.in', role: 'Sales User' }] },
    guesses: ['invites'],
    edited: false,
  },
  lead_owners: {
    values: {
      rule: 'Round Robin',
      users: ['ravi@greenfield.in', 'meera@greenfield.in'],
    },
    guesses: ['rule', 'users'],
    edited: false,
  },
  deal_stages: {
    values: {
      stages: [
        { label: 'Enquiry', color: 'gray' },
        { label: 'Site visit', color: 'blue' },
        { label: 'Quotation', color: 'orange' },
      ],
    },
    guesses: ['stages'],
    edited: false,
  },
  currency: {
    values: { currency: 'INR' },
    guesses: ['currency'],
    edited: false,
  },
  lead_sources: {
    values: { sources: ['Email', 'IndiaMART', 'Dealer'] },
    guesses: ['sources'],
    edited: false,
  },
}

// for each step that takes a draft part: one edit in its piece, and the part and key it changes
const DRAFT_EDITS = {
  website: {
    edit: (draft) => (draft.name = 'Greenfield Farms'),
    changes: ['brand', 'brand_name'],
  },
  channels: {
    edit: (draft) => draft.push('import'),
    changes: ['lead_channels', 'channels'],
  },
  form: {
    edit: (draft) => draft.fields.push('City'),
    changes: ['website_form', 'fields'],
  },
  team: {
    edit: (draft) => (draft[0].role = 'Sales Manager'),
    changes: ['team_invites', 'invites'],
  },
  owners: {
    edit: (draft) => draft.turns.pop(),
    changes: ['lead_owners', 'users'],
  },
  pipeline: {
    edit: (draft) => (draft.stages[1].label = 'Demo'),
    changes: ['deal_stages', 'stages'],
  },
  lead_sources: {
    edit: (draft) => (draft[1].label = 'Trade show'),
    changes: ['lead_sources', 'sources'],
  },
}

function readServerSteps() {
  const source = fs.readFileSync(SERVER_STEPS, 'utf8')
  return [...source.matchAll(/SetupStep\("(\w+)", "(\w+)"/g)].map(
    ([, key, kind]) => ({ key, kind }),
  )
}

/* The part names of the server's draft (`Parts` in setup_draft.py). */
function readServerParts() {
  const source = fs.readFileSync(SERVER_DRAFT, 'utf8')
  const parts = source.match(/class Parts\(Strict\):\n((?:\t.*\n)+)/)[1]
  return [...parts.matchAll(/^\t(\w+): Part\[/gm)].map(([, name]) => name)
}

/* The step's stored part, or its parts by name when it takes several. */
function getStoredPart(step) {
  const { part } = step.draft
  if (!Array.isArray(part)) return structuredClone(PARTS[part])
  return Object.fromEntries(
    part.map((name) => [name, structuredClone(PARTS[name])]),
  )
}

/* toPart's result by part name, whether the step takes one part or several. */
function getSavedParts(step, pieceDraft, stored) {
  const saved = step.draft.toPart(pieceDraft, stored)
  return Array.isArray(step.draft.part) ? saved : { [step.draft.part]: saved }
}

/* The piece's .vue file, from the step file's import (or the list helper's). */
function getPieceFile(step) {
  const name = step.kind === 'extra' && step.section === 'lists'
  const file = name ? 'defineListStep' : step.key
  const source = fs.readFileSync(
    path.join(FLOW_SETUP, `steps/${file}.js`),
    'utf8',
  )
  const piece = source.match(/import\('\.\.\/pieces\/(\w+)\.vue'\)/)?.[1]
  return piece && path.join(FLOW_SETUP, `pieces/${piece}.vue`)
}

/* The piece file and its parts' files (pieces/email for EmailPiece.vue). */
function getPieceSources(file) {
  const folder = path.join(
    path.dirname(file),
    path
      .basename(file, '.vue')
      .replace(/Piece$/, '')
      .toLowerCase(),
  )
  const parts = fs.existsSync(folder)
    ? fs.readdirSync(folder).filter((entry) => /\.(vue|js)$/.test(entry))
    : []
  return [file, ...parts.map((entry) => path.join(folder, entry))].map((part) =>
    fs.readFileSync(part, 'utf8'),
  )
}

/* Every step before `step` answered: it is the one that opens (an extra opens from Ready). */
function getStepsBefore(step) {
  const before = PIECES.slice(0, PIECES.indexOf(step))
  const steps = Object.fromEntries(
    before
      .filter((entry) => entry.kind !== 'extra')
      .map((entry) => [entry.key, 'done']),
  )
  if (step.kind !== 'extra') return steps
  return Object.fromEntries(
    PIECES.filter((entry) => !['extra', 'end'].includes(entry.kind)).map(
      (entry) => [entry.key, 'done'],
    ),
  )
}

let scope
function start(steps) {
  scope?.stop()
  stored = { ...steps }
  status.data = { ...SAVED, setup_steps: { ...steps } }
  scope = effectScope()
  return scope.run(() => createFlowSetup({ onGuided: vi.fn() }))
}

function open(step) {
  const setup = start(getStepsBefore(step))
  if (step.kind === 'extra') setup.openExtra(step.key)
  return setup
}

const linesOf = (setup, key) =>
  setup.state.messages.filter((message) => message.piece === key)

beforeEach(() => {
  localStorage.clear()
  // the cached draft: nothing drafted
  draftResource.data = { parts: {} }
})
afterEach(() => scope?.stop())

describe('the server and the steps', () => {
  it('lists the same steps, in the same order and kind', () => {
    expect(STEPS.map(({ key, kind }) => ({ key, kind }))).toEqual(
      readServerSteps(),
    )
  })
})

describe('the draft parts', () => {
  it('are declared by the steps the describe-first draft fills', () => {
    const steps = PIECES.filter((step) => step.draft).map((step) => step.key)
    expect(steps).toEqual(Object.keys(DRAFT_EDITS))
  })

  it('name only parts the server keeps', () => {
    const names = PIECES.flatMap((step) => [step.draft?.part ?? []].flat())
    expect(readServerParts()).toEqual(expect.arrayContaining(names))
    expect(Object.keys(PARTS).sort()).toEqual([...names].sort())
  })
})

describe.each(PIECES.map((step) => [step.key, step]))(
  'step %s',
  (key, step) => {
    it('declares its copy, its piece and a scene the preview has', () => {
      expect(SECTIONS.map((section) => section.key)).toContain(step.section)
      expect(['step', 'branch', 'extra', 'end']).toContain(step.kind)
      expect(step.piece, 'piece').toBeTypeOf('object')
      expect(step.say.ask, 'say.ask').toBeTypeOf('function')
      expect(step.say.back, 'say.back').toBeTypeOf('function')
      expect(step.preview?.scene, 'preview.scene').toBeDefined()
      for (const steps of [{}, { pipeline: 'done' }])
        expect(Object.keys(REGIONS)).toContain(getScene(step, steps))
      // a record scene names a sample record, and a field scene a Details field with a list
      const { record, field } = step.preview
      for (const steps of [{}, { pipeline: 'done' }]) {
        const scene = getScene(step, steps)
        if (REGIONS[scene].page === 'record')
          expect(Object.keys(RECORDS), 'preview.record').toContain(record)
        if (scene === 'field')
          expect(getSceneFields(record), 'preview.field').toContain(field)
        // a list step's scene holds open the list the step edits
        if (!(step.key in LISTS)) continue
        const preview = { ...EMPTY_PREVIEW, ...step.preview, region: scene }
        expect(getRecordScene(preview, {}).list, 'the open list').toBe(step.key)
      }
      expect(step.toFlow(EMPTY_PREVIEW)).toBeTypeOf('object')
      // the history's question reads the same whatever the status is now
      expect(step.say.asked({}), 'say.asked').toEqual(step.say.asked(SAVED))
      if (step.kind === 'end') return
      expect(step.result, 'result(status)').toBeTypeOf('function')
      // a result line from a status that holds nothing of this step yet
      for (const saved of [SAVED, {}])
        expect(step.result(saved, {})).toBeTypeOf('string')
    })

    it('opens its draft part in its piece and saves it back as edited', () => {
      if (!step.draft) return
      const { toPiece, line } = step.draft
      const stored = getStoredPart(step)
      expect(line(stored), 'line(part)').toMatch(/\S/)

      // untouched: the same values, Flow's guesses kept
      const same = getSavedParts(step, toPiece(stored), stored)
      for (const [name, part] of Object.entries(same))
        expect(part).toEqual({ ...PARTS[name], edited: true })

      const pieceDraft = toPiece(stored)
      const { edit, changes } = DRAFT_EDITS[key]
      edit(pieceDraft)
      const saved = getSavedParts(step, pieceDraft, stored)
      const [changed, changedKey] = changes
      for (const [name, part] of Object.entries(saved)) {
        expect(part.edited, `${name} edited`).toBe(true)
        const guesses = PARTS[name].guesses.filter(
          (guess) => name !== changed || guess !== changedKey,
        )
        expect(part.guesses, `${name} guesses`).toEqual(guesses)
      }
      expect(saved[changed].values[changedKey]).not.toEqual(
        PARTS[changed].values[changedKey],
      )
    })

    it('starts its piece on the draft in a review row, and saves only the draft', () => {
      if (!step.draft) return
      const [file] = getPieceSources(getPieceFile(step))
      expect(file, 'step.review').toMatch(/step\.review\b|isReview/)
      expect(step.draft.label(), 'draft.label()').toMatch(/\S/)
      expect(step.draft.icon, 'draft.icon').toMatch(/^lucide-/)
    })

    it('builds its piece on useStep, with its buttons from PieceActions', () => {
      const sources = getPieceSources(getPieceFile(step))
      const all = sources.join('\n')
      expect(all, 'useStep').toMatch(/useStep\(/)
      expect(all, 'PieceActions or PieceChoices').toMatch(
        /<Piece(Actions|Choices)\b/,
      )
      // the row's one solid button is PieceActions' primary
      expect(all, 'a solid button of its own').not.toMatch(/variant="solid"/)
    })

    if (step.kind === 'end') return

    it('opens with its question and frames its scene', () => {
      const setup = open(step)
      expect(setup.state.open.key).toBe(key)
      expect(setup.setupPreview.region).toBe(getScene(step, setup.state.steps))
      const asked = step.say.ask(SAVED)
      if (asked.length)
        expect(linesOf(setup, key).map((line) => line.text)).toEqual(
          expect.arrayContaining(asked),
        )
    })

    it('keeps its result line after a reload, in this browser and in another', async () => {
      const setup = open(step)
      const steps = { ...setup.state.steps, [key]: 'done' }
      const line = step.result(SAVED, steps)
      await setup.finishPiece(key, { line })
      await nextTick()

      const kept = start({ ...stored })
      expect(linesOf(kept, key).at(-1)).toMatchObject({
        kind: 'ok',
        text: line,
      })

      // another browser: Flow's question, then the line drawn from saved data
      localStorage.clear()
      const other = start({ ...stored })
      const lines = linesOf(other, key)
      expect(lines.map((entry) => entry.text)).toEqual([
        ...step.say.asked(SAVED),
        getResultLine(step, other.status.data, other.state.steps),
      ])
      expect(lines.at(-1).kind).toBe('ok')
    })

    it('reopens on Change from its line, and again after Keep it as it was', async () => {
      if (!step.say.change) return
      const setup = open(step)
      await setup.finishPiece(key, { line: step.result(SAVED, {}) })
      if (isSubStep(key)) expect(setup.getSubStepAction(key)).toBe('change')
      else if (setup.state.open.key !== key)
        expect(setup.getStepSwitch(step.section)).toBe('change')
      for (let round = 0; round < 2; round++) {
        setup.startChange(key)
        expect(setup.state.open).toMatchObject({ key, change: true })
        expect(setup.state.messages.at(-1).text).toBe(step.say.change())
        setup.cancelChange()
        expect(setup.state.open.key).not.toBe(key)
      }
    })

    it('shows its put-off line after a reload when skipped', async () => {
      if (!step.say.skipped) return
      const setup = open(step)
      await setup.skipPiece(key, step.say.skipped())
      localStorage.clear()
      const other = start({ ...stored })
      expect(linesOf(other, key).at(-1)).toMatchObject({
        kind: 'ok',
        text: step.say.skipped(),
      })
    })
  },
)

// chips get a new id each time they are made
const withoutIds = (value) =>
  JSON.parse(
    JSON.stringify(value, (key, entry) => (key === 'id' ? undefined : entry)),
  )

/* The describe-first path after the card: the review list opens on a reload while the draft has parts. */
const DRAFTED = { sample_data: 'done', website: 'done', describe: 'done' }

function startReview() {
  if (!Object.keys(draftResource.data.parts).length)
    draftResource.data = { parts: structuredClone(PARTS) }
  return start(DRAFTED)
}

/* A review row's piece: useStep in review mode, as the step's own piece starts it. */
function mountReviewRow(setup) {
  let step
  const app = createApp({
    setup() {
      step = useStep({ draft: (_, { drafted }) => drafted })
      return () => h(PieceActions, { primary: { label: 'Apply' } })
    },
  })
  app.config.globalProperties.__ = __
  app.provide('flowSetup', setup)
  const root = document.createElement('div')
  app.mount(root)
  return { app, root, step }
}

describe('the review list', () => {
  it('is an end page the server keeps no status for, never done', () => {
    const review = PIECES.find((step) => step.key === 'review')
    expect(review.kind).toBe('end')
    expect(isSectionDone('review', { review: 'done' })).toBe(false)
    expect(readServerSteps().map((step) => step.key)).not.toContain('review')
  })

  it('opens after a reload of a drafted run, with a row per drafted step in step order', () => {
    const setup = startReview()
    expect(setup.state.open.key).toBe('review')
    const rows = getReviewRows(setup.draft.data.parts)
    expect(rows.map((row) => row.key)).toEqual(
      DRAFT_STEPS.map((step) => step.key),
    )
    expect(rows.every((row) => row.isGuess)).toBe(true)
  })

  it('is never opened on the step-by-step path', () => {
    draftResource.data = { parts: structuredClone(PARTS) }
    const setup = start({ ...DRAFTED, describe: 'skipped' })
    expect(setup.state.open.key).toBe('channels')
  })

  it('goes back to the review list after a Change of an earlier step', async () => {
    const setup = startReview()
    setup.startChange('website')
    expect(setup.state.open).toMatchObject({ key: 'website', resume: 'review' })
    await setup.finishPiece('website', { line: 'Brand updated' })
    expect(setup.state.open.key).toBe('review')
  })

  it('goes on to the next step on Continue, saving no status of its own', async () => {
    const setup = startReview()
    call.mockClear()
    await setup.finishPiece('review')
    expect(setup.state.open.key).toBe('channels')
    expect(call).not.toHaveBeenCalledWith(
      'crm.api.setup.set_step',
      expect.anything(),
    )
  })

  describe.each(DRAFT_STEPS.map((step) => [step.key, step]))(
    'row %s',
    (key, step) => {
      let app
      afterEach(() => app?.unmount())

      it('opens its piece on the draft, saves the edit to the draft, and keeps it after a reload', async () => {
        const setup = startReview()
        const stored = getDraftPart(step, setup.draft.data.parts)
        const row = getReviewRows(setup.draft.data.parts).find(
          (entry) => entry.key === key,
        )
        expect(row.line).toBe(step.draft.line(stored))

        setup.openReviewRow(key)
        expect(setup.state.open).toMatchObject({ key: 'review', review: key })
        expect(setup.setupPreview.region).toBe(
          getScene(step, setup.state.steps),
        )
        let mounted = mountReviewRow(setup)
        app = mounted.app
        expect(mounted.step.key).toBe(key)
        expect(mounted.step.isReview).toBe(true)
        expect(withoutIds(mounted.step.draft.value)).toEqual(
          withoutIds(step.draft.toPiece(stored)),
        )

        // Done is the one solid button; Keep it as it was goes back to the list
        const labels = () =>
          [...mounted.root.querySelectorAll('button')].map((button) => [
            button.getAttribute('label'),
            button.getAttribute('variant'),
          ])
        DRAFT_EDITS[key].edit(mounted.step.draft.value)
        await nextTick()
        expect(labels()).toEqual([
          ['Done', 'solid'],
          ['Undo my changes', 'ghost'],
          ['Keep it as it was', 'ghost'],
        ])

        call.mockClear()
        await mounted.step.review.save(mounted.step.draft.value)
        expect(setup.state.open.review).toBeNull()
        expect(setup.state.open.key).toBe('review')
        // the draft only: no record is saved and no step is set
        expect(call.mock.calls.map(([method]) => method)).toEqual([
          'crm.api.setup.draft.save_setup_draft',
        ])
        const [part, changedKey] = DRAFT_EDITS[key].changes
        const saved = setup.draft.data.parts[part]
        expect(saved.edited).toBe(true)
        expect(saved.guesses).not.toContain(changedKey)

        // a reload: the review list again, the row from the edited part
        app.unmount()
        const reloaded = startReview()
        expect(reloaded.state.open.key).toBe('review')
        const edited = getReviewRows(reloaded.draft.data.parts).find(
          (entry) => entry.key === key,
        )
        expect(edited.line).toBe(
          step.draft.line(getDraftPart(step, reloaded.draft.data.parts)),
        )

        // Keep it as it was closes the row with nothing saved
        reloaded.openReviewRow(key)
        mounted = mountReviewRow(reloaded)
        app = mounted.app
        call.mockClear()
        const keep = [...mounted.root.querySelectorAll('button')].find(
          (button) => button.getAttribute('label') === 'Keep it as it was',
        )
        keep.click()
        expect(reloaded.state.open.review).toBeNull()
        expect(call).not.toHaveBeenCalled()
      })
    },
  )
})

describe('PieceActions', () => {
  let app
  afterEach(() => app?.unmount())

  function mountRow({ open = {}, steps = {}, props = {}, draft } = {}) {
    const setup = {
      state: reactive({ busy: false, steps, open: { key: 'team', ...open } }),
      setupPreview: reactive({}),
      status: reactive({ data: {} }),
      cancelChange: vi.fn(),
      skipPiece: vi.fn(),
      finishPiece: vi.fn(() => Promise.resolve(true)),
    }
    let step
    const root = document.createElement('div')
    app = createApp({
      setup() {
        step = useStep({ draft })
        return () => h(PieceActions, props)
      },
    })
    app.config.globalProperties.__ = __
    app.provide('flowSetup', setup)
    app.mount(root)
    const buttons = () =>
      [...root.querySelectorAll('button')].map((button) => [
        button.getAttribute('label'),
        button.getAttribute('variant'),
      ])
    return { setup, step, buttons, root }
  }

  const PRIMARY = { label: 'Send 1 invite', onClick: vi.fn() }

  it('draws the one solid button, then the way out', () => {
    const { buttons } = mountRow({
      props: { primary: PRIMARY, skip: 'Just me for now' },
    })
    expect(buttons()).toEqual([
      ['Send 1 invite', 'solid'],
      ['Just me for now', 'ghost'],
    ])
  })

  it('offers Keep it as it was on a Change, in place of the skip', () => {
    const { buttons, root, setup } = mountRow({
      open: { change: true },
      props: { primary: PRIMARY, skip: 'Just me for now' },
    })
    expect(buttons().map(([label]) => label)).toEqual([
      'Send 1 invite',
      'Keep it as it was',
    ])
    root.querySelectorAll('button')[1].click()
    expect(setup.cancelChange).toHaveBeenCalledWith(undefined)
  })

  it('offers Not now on an extra not applied yet', () => {
    const { buttons, root, setup } = mountRow({
      open: { key: 'lost_reasons', change: true },
      props: { primary: PRIMARY },
    })
    expect(buttons().at(-1)).toEqual(['Not now', 'ghost'])
    root.querySelectorAll('button')[1].click()
    expect(setup.cancelChange).toHaveBeenCalledWith('Not now')
  })

  it('adds Undo while the draft is edited, and takes it away after', async () => {
    const { buttons, step } = mountRow({
      open: { key: 'pipeline', change: true },
      steps: { pipeline: 'done' },
      draft: () => [{ id: 1, label: 'Demo' }],
      props: { primary: PRIMARY },
    })
    expect(buttons().map(([label]) => label)).not.toContain('Undo my changes')
    step.draft.value = [{ id: 1, label: 'Demo given' }]
    await nextTick()
    expect(buttons().map(([label]) => label)).toEqual([
      'Send 1 invite',
      'Undo my changes',
      'Keep it as it was',
    ])
    step.undo()
    await nextTick()
    expect(buttons().map(([label]) => label)).not.toContain('Undo my changes')
  })

  it('skips with the step’s put-off line', () => {
    const { root, setup } = mountRow({ props: { skip: 'Just me for now' } })
    root.querySelector('button').click()
    expect(setup.skipPiece).toHaveBeenCalledWith('team', 'Just me for now')
  })
})

describe('useStep', () => {
  let app
  afterEach(() => app?.unmount())

  function mountStep(options, { finished = true, prefill = null } = {}) {
    const setup = {
      state: reactive({
        busy: false,
        steps: {},
        open: { key: 'team', prefill },
      }),
      setupPreview: reactive({}),
      status: reactive({ data: {} }),
      finishPiece: vi.fn(() => Promise.resolve(finished)),
      skipPiece: vi.fn(),
      cancelChange: vi.fn(),
    }
    let step
    app = createApp({
      setup() {
        step = useStep(options)
        return () => null
      },
    })
    app.provide('flowSetup', setup)
    app.mount(document.createElement('div'))
    return { setup, step }
  }

  it('puts the preview back on close, unless a save went through', async () => {
    const restore = vi.fn()
    const { step } = mountStep({ restore })
    await step.finish({ line: '1 invite sent' })
    app.unmount()
    app = null
    expect(restore).not.toHaveBeenCalled()
  })

  it('puts the preview back when the step could not be saved', async () => {
    const restore = vi.fn()
    const { step } = mountStep({ restore }, { finished: false })
    expect(await step.finish({ line: '1 invite sent' })).toBe(false)
    app.unmount()
    app = null
    expect(restore).toHaveBeenCalledOnce()
  })

  it("takes Flow's fill waiting when the piece opens, and the next one", async () => {
    const fill = vi.fn()
    const { setup } = mountStep({ fill }, { prefill: { invites: [] } })
    expect(fill).toHaveBeenCalledWith({ invites: [] })
    setup.state.open.prefill = { invites: [{ email: 'ravi@greenfield.in' }] }
    await nextTick()
    expect(fill).toHaveBeenCalledTimes(2)
  })
})
