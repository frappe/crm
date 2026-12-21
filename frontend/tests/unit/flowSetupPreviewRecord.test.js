import { describe, expect, it } from 'vitest'

const {
  RECORDS,
  getDetailsLayout,
  getPickedValues,
  getPreviewTabs,
  getRecordScene,
  getSceneFields,
} = await import('@/components/FlowSetup/preview/previewRecord')
const { getSavedRows } = await import('@/components/FlowSetup/pieces/lists')

const fields = (layout) =>
  layout[0].sections.flatMap((section) =>
    section.columns.flatMap((column) => column.fields),
  )

const SOURCES = [
  { label: 'Referral', color: 'gray' },
  { label: 'Walk In', color: 'gray' },
]

describe('getRecordScene', () => {
  it('holds the lead header open on the draft statuses', () => {
    const statuses = [
      { label: 'New', color: 'gray' },
      { label: 'Won', color: 'green', closed: true },
    ]
    const scene = getRecordScene(
      { record: 'lead', region: 'status', lists: { lead_statuses: statuses } },
      {},
    )
    expect(scene).toMatchObject({ record: 'lead', open: 'status' })
    // the header menu shows every status; the closed ones are not choices
    expect(scene.statuses).toEqual(statuses)
    expect(scene.choices).toEqual([{ label: 'New', color: 'gray' }])
  })

  it("holds a field open on its list's open rows", () => {
    const scene = getRecordScene(
      {
        record: 'lead',
        region: 'field',
        field: 'source',
        lists: {
          lead_sources: [...SOURCES, { label: 'Old', closed: true }],
        },
      },
      {},
    )
    expect(scene).toMatchObject({ open: 'source', list: 'lead_sources' })
    expect(scene.choices).toEqual(SOURCES)
  })

  it('draws a deal open on Lost Reason as a lost deal', () => {
    const preview = {
      record: 'deal',
      region: 'field',
      field: 'lost_reason',
      stages: [{ label: 'Qualification', color: 'gray' }],
      lists: { lost_reasons: [{ label: 'Pricing' }] },
    }
    expect(getRecordScene(preview, {}).statuses).toEqual([
      { label: 'Lost', color: 'red' },
    ])
  })
})

describe('getDetailsLayout', () => {
  it('lays Details in two columns, every Link without a doctype', () => {
    for (const key of Object.keys(RECORDS)) {
      const layout = getDetailsLayout(RECORDS[key], { open: '' })
      for (const section of layout[0].sections)
        expect(section.columns.length).toBeLessThanOrEqual(2)
      for (const field of fields(layout)) expect(field.options).toBe('')
    }
  })

  it('swaps the open field for the given control, on the draft rows', () => {
    const control = { name: 'OpenLink' }
    const layout = getDetailsLayout(RECORDS.lead, {
      open: 'source',
      control,
      choices: SOURCES,
    })
    const source = fields(layout).find((field) => field.fieldname === 'source')
    expect(source.ui.component).toBe(control)
    expect(source.ui.props.options.map((option) => option.value)).toEqual([
      'Referral',
      'Walk In',
    ])
    expect(fields(layout).filter((field) => field.ui)).toHaveLength(1)
  })

  it('picks the first draft row', () => {
    expect(
      getPickedValues(RECORDS.lead, { open: 'source', choices: SOURCES })
        .source,
    ).toBe('Referral')
  })
})

describe('the record page parts', () => {
  it("draws the record page's tabs in its order", () => {
    expect(getPreviewTabs().map((tab) => tab.value)).toEqual([
      'activity',
      'emails',
      'details',
      'calls',
      'tasks',
      'notes',
      'attachments',
    ])
  })

  it('offers the list fields a field scene can hold open', () => {
    expect(getSceneFields('lead')).toContain('source')
    expect(getSceneFields('deal')).toContain('lost_reason')
  })

  it('reads saved rows open first, closed last', () => {
    const status = {
      lead_statuses: [
        { name: 'Won', color: 'green', type: 'Won' },
        { name: 'New', color: 'gray', type: 'Open' },
      ],
    }
    const rows = getSavedRows(status, 'lead_statuses')
    expect(rows.at(-1)).toMatchObject({ label: 'Won', closed: true })
    expect(rows[0]).toEqual({ label: 'New', color: 'gray' })
  })
})
