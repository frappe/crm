import {
  getActivityCounts,
  getCardActions,
  getCardColumn,
  getCardCountTabs,
  getCardStatusColumn,
  getColumnDotColor,
  getColumnStatusColors,
  getKanbanExtraFields,
  getRecordPhone,
  hasCardFoot,
} from '@/utils/kanbanCard'

const ALL_TABS = ['calls', 'tasks', 'notes']
const leadMeta = {
  name: 'CRM Lead',
  title_field: 'lead_name',
  image_field: 'image',
  fields: [
    { fieldname: 'lead_name', fieldtype: 'Data' },
    { fieldname: 'email', fieldtype: 'Data', options: 'Email' },
    { fieldname: 'mobile_no', fieldtype: 'Data', options: 'Phone' },
    { fieldname: 'phone', fieldtype: 'Data', options: 'Phone' },
    { fieldname: 'status', fieldtype: 'Link', options: 'CRM Lead Status' },
  ],
}
const plainMeta = {
  name: 'Voucher',
  fields: [{ fieldname: 'title', fieldtype: 'Data' }],
}

const actionKeys = (options) => getCardActions(options).map((a) => a.key)

describe('kanban card counts', () => {
  it('counts emails and comments by default for a doctype that takes email', () => {
    expect(getCardCountTabs(leadMeta)).toEqual(['emails', 'comments'])
  })

  it('counts only comments by default for a doctype with no email', () => {
    expect(getCardCountTabs(plainMeta)).toEqual(['comments'])
  })

  it("counts what kanban.js's counts name, in its order", () => {
    const counts = ['tasks', 'emails', 'notes']
    expect(getCardCountTabs(leadMeta, counts)).toEqual(counts)
    expect(getCardCountTabs(leadMeta, [])).toEqual([])
  })

  it('reads the counts get_kanban_view adds', () => {
    const record = {
      _email_count: 2,
      _comment_count: 3,
      _note_count: 1,
      _task_count: 0,
    }
    expect(getActivityCounts(record)).toEqual({
      emails: 2,
      comments: 3,
      notes: 1,
      tasks: 0,
    })
  })
})

describe('kanban card "+" actions', () => {
  const can = { note: true, task: true, call: true }

  it('offers note, task and call in that order', () => {
    expect(actionKeys({ activityTabs: ALL_TABS, can, phone: '+91 1' })).toEqual(
      ['note', 'task', 'call'],
    )
  })

  it('offers no call without a phone or with calling off', () => {
    expect(actionKeys({ activityTabs: ALL_TABS, can, phone: '' })).toEqual([
      'note',
      'task',
    ])
    const noCalling = { ...can, call: false }
    expect(
      actionKeys({ activityTabs: ALL_TABS, can: noCalling, phone: '+91 1' }),
    ).toEqual(['note', 'task'])
  })

  it('offers only what the timeline holds and the user may add', () => {
    expect(
      actionKeys({ activityTabs: ['notes'], can, phone: '+91 1' }),
    ).toEqual(['note'])
    expect(
      actionKeys({ activityTabs: ALL_TABS, can: { task: true }, phone: '' }),
    ).toEqual(['task'])
  })

  it('offers nothing for a doctype with no activity tabs', () => {
    expect(actionKeys({ can, phone: '+91 1' })).toEqual([])
  })

  it("follows a page script's cardActions, in its order, over activityTabs", () => {
    const cardActions = ['call', 'note', 'likes']
    expect(
      actionKeys({ cardActions, activityTabs: ['tasks'], can, phone: '1' }),
    ).toEqual(['call', 'note'])
    expect(actionKeys({ cardActions, can, phone: '' })).toEqual(['note'])
    expect(
      actionKeys({ cardActions: [], activityTabs: ALL_TABS, can }),
    ).toEqual([])
  })
})

describe('kanban column dots', () => {
  const statusColors = { New: 'gray', Qualified: '#22c55e' }

  it("default to the status's colour on a board split by a coloured status", () => {
    const colors = getColumnStatusColors(leadMeta, statusColors, 'status')
    expect(getColumnDotColor({ name: 'Qualified' }, 3, colors)).toBe('#22c55e')
  })

  it('keep the colour the user picked', () => {
    const colors = getColumnStatusColors(leadMeta, statusColors, 'status')
    expect(getColumnDotColor({ name: 'New', color: 'red' }, 0, colors)).toBe(
      'red',
    )
  })

  it("read a saved colour equal to the column's turn colour as not picked", () => {
    const colors = getColumnStatusColors(leadMeta, statusColors, 'status')
    // the old board saved blue, the second turn colour, on a card move
    expect(
      getColumnDotColor({ name: 'Qualified', color: 'blue' }, 1, colors),
    ).toBe('#22c55e')
    // blue at another position was picked
    expect(
      getColumnDotColor({ name: 'Qualified', color: 'blue' }, 2, colors),
    ).toBe('blue')
  })

  it('keep a saved colour on a board with no status colours', () => {
    expect(getColumnDotColor({ name: 'a@x.com', color: 'blue' }, 1, null)).toBe(
      'blue',
    )
  })

  it("take CRM's colours in turn on any other board", () => {
    expect(getColumnStatusColors(leadMeta, statusColors, 'lead_owner')).toBe(
      null,
    )
    expect(getColumnStatusColors(leadMeta, null, 'status')).toBe(null)
    expect(getColumnDotColor({ name: 'a@x.com' }, 1, null)).toBe('blue')
  })
})

describe('kanban card fields', () => {
  it('fetches the status and every phone besides the list extra fields', () => {
    expect(getKanbanExtraFields(leadMeta)).toEqual([
      'lead_name',
      'image',
      'status',
      'mobile_no',
      'phone',
    ])
    expect(getKanbanExtraFields(null)).toEqual([])
  })

  it('calls the first phone the record has', () => {
    expect(getRecordPhone({ mobile_no: '', phone: '22' }, leadMeta)).toBe('22')
    expect(getRecordPhone({ mobile_no: '11', phone: '22' }, leadMeta)).toBe(
      '11',
    )
    expect(getRecordPhone({}, leadMeta)).toBe('')
  })

  it('draws a status dot only for a status with colours', () => {
    expect(getCardStatusColumn(leadMeta, { New: 'gray' })).toEqual({
      key: 'status',
      type: 'Link',
      options: 'CRM Lead Status',
    })
    expect(getCardStatusColumn(leadMeta, null)).toBeNull()
    expect(getCardStatusColumn(plainMeta, { New: 'gray' })).toBeNull()
  })

  it('draws no status dot on a board split by the status', () => {
    const colors = { New: 'gray' }
    expect(getCardStatusColumn(leadMeta, colors, 'status')).toBeNull()
    expect(getCardStatusColumn(leadMeta, colors, 'lead_owner').key).toBe(
      'status',
    )
  })

  it('types a card cell from its field, and keeps an unknown one by key', () => {
    expect(getCardColumn(leadMeta.fields, 'email')).toEqual({
      key: 'email',
      type: 'Data',
      options: 'Email',
    })
    expect(getCardColumn(leadMeta.fields, 'name')).toEqual({ key: 'name' })
  })
})

describe('kanban card foot', () => {
  it('is left out when kanban.js names no counts and no card actions', () => {
    expect(hasCardFoot({ counts: [], cardActions: [] })).toBe(false)
    expect(hasCardFoot({ counts: [], cardActions: ['note'] })).toBe(true)
    expect(hasCardFoot({ counts: ['emails'], cardActions: [] })).toBe(true)
    // without a kanban.js a card counts emails and comments
    expect(hasCardFoot({ counts: null, cardActions: null })).toBe(true)
    expect(hasCardFoot()).toBe(true)
  })
})
