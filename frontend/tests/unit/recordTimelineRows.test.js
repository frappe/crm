import { getFromRecordBands } from '@/components/GenericRecord/timeline/fromRecord'
import { getSlaBadge } from '@/components/GenericRecord/timeline/slaBadge'
import { dayjsLocal } from 'frappe-ui'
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
vi.mock('@/components/GenericRecord/timeline/ConvertedRow.vue', () => ({
  default: {},
}))

const lead = { doctype: 'CRM Lead', name: 'CRM-LEAD-0001' }
const row = (key, type = 'log', extra = {}) => ({ key, type, ...extra })
const fromLead = (key, type = 'version') =>
  row(key, type, { from_record: lead })
const created = row('creation', 'log', { data: { subtype: 'created' } })
const converted = {
  ...created,
  type: 'converted',
  data: { record: lead, doctype: 'CRM Deal' },
}

describe('getTimelineRows', () => {
  it("gives CRM's renderers for calls, notes, tasks, SLA events and the converted row", () => {
    const rows = getTimelineRows()
    expect(Object.keys(rows)).toEqual([
      'call',
      'note',
      'task',
      'sla',
      'converted',
    ])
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

  it('bands the first run, and turns the created row into a converted row after it', () => {
    const rows = [
      fromLead('lead:creation', 'log'),
      fromLead('lead:call', 'call'),
      created,
      row('note', 'note'),
      row('edited'),
    ]
    const { rows: shown, bands } = getFromRecordBands(rows, rows, 'CRM Deal')
    expect(shown.map((r) => r.key)).toEqual([
      'lead:creation',
      'lead:call',
      'creation',
      'note',
      'edited',
    ])
    expect(shown[2]).toEqual(converted)
    expect(bands).toEqual({ 'lead:creation': { kind: 'from', record: lead } })
  })

  it('shows the converted row once, and tags a later run', () => {
    const rows = [
      fromLead('lead:1'),
      row('call:1', 'call'),
      fromLead('lead:2'),
      created,
      row('call:2', 'call'),
      fromLead('lead:3'),
    ]
    const { rows: shown, bands } = getFromRecordBands(rows, rows, 'CRM Deal')
    expect(shown.map((r) => r.key)).toEqual([
      'lead:1',
      'creation',
      'call:1',
      'lead:2',
      'call:2',
      'lead:3',
    ])
    expect(bands).toEqual({
      'lead:1': { kind: 'from', record: lead },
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
    const { rows, bands } = getFromRecordBands(
      calls,
      [created, ...calls],
      'CRM Deal',
    )
    expect(rows).toEqual([calls[0], converted, calls[1]])
    expect(bands).toEqual({ 'lead:call': { kind: 'from', record: lead } })
  })

  it('draws no converted row for a record with no created row', () => {
    const rows = [fromLead('lead:call', 'call'), row('call', 'call')]
    expect(getFromRecordBands(rows)).toEqual({
      rows,
      bands: { 'lead:call': { kind: 'from', record: lead } },
    })
  })
})

describe('getSlaBadge', () => {
  const now = dayjsLocal('2026-12-06 12:00:00')

  it('shows how long a passed deadline is past due', () => {
    const sla = { event: 'overdue', late_by: 4080 }
    expect(getSlaBadge(sla, now)).toEqual({
      label: 'Missed by 1h 8m',
      theme: 'red',
    })
  })

  it('shows the time left to an open first response deadline', () => {
    const sla = { event: 'started', due: '2026-12-06 13:40:00' }
    expect(getSlaBadge(sla, now)).toEqual({
      label: 'Due in 1h 40m',
      theme: 'amber',
    })
  })

  it('shows the time left to an open rolling reply deadline', () => {
    const sla = { event: 'reply_due', due: '2026-12-06 12:45:00' }
    expect(getSlaBadge(sla, now)).toEqual({
      label: 'Reply due in 45m',
      theme: 'amber',
    })
    const passed = { event: 'reply_due', due: '2026-12-06 11:45:00' }
    expect(getSlaBadge(passed, now)).toBeNull()
  })

  it('shows nothing once answered, past the deadline, or without one', () => {
    const due = '2026-12-06 13:40:00'
    const answered = { event: 'started', due, responded_on: '2026-12-06 11:00' }
    expect(getSlaBadge(answered, now)).toBeNull()
    expect(
      getSlaBadge({ event: 'started', due: '2026-12-06 11:00:00' }, now),
    ).toBeNull()
    expect(getSlaBadge({ event: 'started', due: null }, now)).toBeNull()
    expect(getSlaBadge({ event: 'response', late: false }, now)).toBeNull()
  })
})
