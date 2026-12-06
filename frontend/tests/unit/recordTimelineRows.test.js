import { getFromRecordBands } from '@/components/GenericRecord/timeline/fromRecord'
import {
  getPlainRowTypes,
  getTimelineRows,
  TIMELINE_ROWS,
} from '@/components/GenericRecord/timeline/rows'

// the row components load data on import; these tests need only the map
vi.mock('@/components/Activities/CallArea.vue', () => ({ default: {} }))
vi.mock('@/components/GenericRecord/timeline/NoteRow.vue', () => ({
  default: {},
}))
vi.mock('@/components/GenericRecord/timeline/SlaRow.vue', () => ({
  default: {},
}))

const lead = { doctype: 'CRM Lead', name: 'CRM-LEAD-0001' }
const row = (key, type = 'log', extra = {}) => ({ key, type, ...extra })
const fromLead = (key, type = 'version') =>
  row(key, type, { from_record: lead })
const created = row('creation', 'log', { data: { subtype: 'created' } })

describe('getTimelineRows', () => {
  it("gives CRM's renderers for calls, notes, tasks and SLA events", () => {
    const rows = getTimelineRows()
    expect(Object.keys(rows)).toEqual(['call', 'note', 'task', 'sla'])
    expect(rows.call.row).toBeTruthy()
    expect(rows.call.icon).toBeTruthy()
  })

  it("puts a script's renderers over CRM's", () => {
    const Row = { name: 'Row' }
    const Icon = { name: 'Icon' }
    const rows = getTimelineRows({
      note: Row,
      call: { icon: Icon },
      meeting: { row: Row, icon: Icon },
    })
    // a bare component is the row alone
    expect(rows.note).toEqual({ row: Row })
    // an icon alone keeps CRM's row
    expect(rows.call).toEqual({ row: TIMELINE_ROWS.call.row, icon: Icon })
    expect(rows.meeting).toEqual({ row: Row, icon: Icon })
    expect(rows.task).toBe(TIMELINE_ROWS.task)
  })

  it('takes no overrides', () => {
    expect(getTimelineRows(null)).toEqual(TIMELINE_ROWS)
  })
})

describe('getPlainRowTypes', () => {
  it('lists the types no renderer and no built-in row draws', () => {
    const activities = [
      row('a', 'email'),
      row('b', 'call'),
      row('c', 'event'),
      row('d', 'event'),
      row('e', 'version'),
      row('f', 'quotation'),
    ]
    expect(getPlainRowTypes(activities, getTimelineRows())).toEqual([
      'event',
      'quotation',
    ])
  })
})

describe('getFromRecordBands', () => {
  it('leaves a feed with no rows of another record as it is', () => {
    const rows = [created, row('edited')]
    expect(getFromRecordBands(rows)).toEqual({ rows, bands: {} })
  })

  it("bands the first run, and draws the converted line in the created row's place", () => {
    const rows = [
      fromLead('lead:creation', 'log'),
      fromLead('lead:call', 'call'),
      created,
      row('note', 'note'),
      row('edited'),
    ]
    const { rows: shown, bands } = getFromRecordBands(rows)
    expect(shown.map((r) => r.key)).toEqual([
      'lead:creation',
      'lead:call',
      'note',
      'edited',
    ])
    expect(bands).toEqual({
      'lead:creation': { kind: 'from', record: lead },
      note: { kind: 'converted', record: lead, created },
    })
  })

  it('shows the converted line once, and tags a later run', () => {
    const rows = [
      fromLead('lead:1'),
      row('call:1', 'call'),
      fromLead('lead:2'),
      created,
      row('call:2', 'call'),
      fromLead('lead:3'),
    ]
    const { bands } = getFromRecordBands(rows)
    expect(bands).toEqual({
      'lead:1': { kind: 'from', record: lead },
      'call:1': { kind: 'converted', record: lead, created },
      'lead:2': { kind: 'tag', record: lead },
      'lead:3': { kind: 'tag', record: lead },
    })
  })

  it('keeps the created row when no own row follows the run', () => {
    const rows = [created, fromLead('lead:1'), fromLead('lead:2')]
    const result = getFromRecordBands(rows)
    expect(result.rows).toBe(rows)
    expect(result.bands).toEqual({ 'lead:1': { kind: 'from', record: lead } })
  })

  it("finds the created row in the record's whole feed for a tab of one type", () => {
    const calls = [fromLead('lead:call', 'call'), row('call', 'call')]
    const { rows, bands } = getFromRecordBands(calls, [created, ...calls])
    expect(rows).toEqual(calls)
    expect(bands).toEqual({
      'lead:call': { kind: 'from', record: lead },
      call: { kind: 'converted', record: lead, created },
    })
  })

  it('draws no converted line for a record with no created row', () => {
    const rows = [fromLead('lead:call', 'call'), row('call', 'call')]
    expect(getFromRecordBands(rows)).toEqual({
      rows,
      bands: { 'lead:call': { kind: 'from', record: lead } },
    })
  })
})
