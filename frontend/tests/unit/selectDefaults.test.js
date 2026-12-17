import { getSelectDefaults } from '@/utils/fieldTransforms'

// CRM Task's Quick Entry layout, as get_fields_layout gives it
const tabs = [
  {
    sections: [
      {
        columns: [
          {
            fields: [
              { fieldname: 'title', fieldtype: 'Data' },
              {
                fieldname: 'priority',
                fieldtype: 'Select',
                options: 'Low\nMedium\nHigh',
              },
              { fieldname: 'all_day', fieldtype: 'Check', default: '0' },
            ],
          },
          {
            fields: [
              {
                fieldname: 'status',
                fieldtype: 'Select',
                options: 'Backlog\nTodo\nIn Progress\nDone\nCanceled',
              },
              {
                fieldname: 'type',
                fieldtype: 'Select',
                options: '\nCall\nMeeting',
              },
              {
                fieldname: 'stage',
                fieldtype: 'Select',
                options: 'A\nB',
                default: 'B',
              },
            ],
          },
        ],
      },
    ],
  },
]

describe('getSelectDefaults', () => {
  it('gives each empty Select its default, else its first option, as the server saves it', () => {
    expect(getSelectDefaults(tabs, {})).toEqual({
      priority: 'Low',
      status: 'Backlog',
      stage: 'B',
    })
  })

  it('keeps a value already set, such as a kanban column', () => {
    expect(getSelectDefaults(tabs, { status: 'Todo', priority: '' })).toEqual({
      priority: 'Low',
      stage: 'B',
    })
  })
})
