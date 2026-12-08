import {
  getActivityCounts,
  getCardActions,
  getCardColumn,
  getCardCountTabs,
  getCardStatusColumn,
  getKanbanExtraFields,
  getRecordPhone,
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
  it('counts emails for a doctype that takes email, and the timeline tabs it holds', () => {
    expect(getCardCountTabs(leadMeta, ALL_TABS)).toEqual([
      'emails',
      'notes',
      'tasks',
    ])
  })

  it('counts nothing for a doctype with no email and no activity tabs', () => {
    expect(getCardCountTabs(plainMeta, [])).toEqual([])
  })

  it('counts only emails when the list script sets no activity tabs', () => {
    expect(getCardCountTabs(leadMeta)).toEqual(['emails'])
  })

  it('reads the counts get_kanban_view adds', () => {
    const record = { _email_count: 2, _note_count: 1, _task_count: 0 }
    expect(getActivityCounts(record)).toMatchObject({
      emails: 2,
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

  it('types a card cell from its field, and keeps an unknown one by key', () => {
    expect(getCardColumn(leadMeta.fields, 'email')).toEqual({
      key: 'email',
      type: 'Data',
      options: 'Email',
    })
    expect(getCardColumn(leadMeta.fields, 'name')).toEqual({ key: 'name' })
  })
})
