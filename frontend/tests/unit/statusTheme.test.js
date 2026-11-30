import {
  getListStatusTheme,
  getStatusMeta,
  getWorkflowTheme,
} from '@/utils/statusTheme'

const workflowMeta = {
  workflow_state_field: 'workflow_state',
  workflow_state_styles: {
    Approved: 'Success',
    Waiting: 'Warning',
    Refused: 'Danger',
    Fresh: 'Primary',
  },
}
const fields = [{ fieldname: 'status', fieldtype: 'Select' }]

describe('workflow theme', () => {
  it("maps the Workflow State's style to a Badge theme", () => {
    expect(getWorkflowTheme(workflowMeta, 'Approved')).toBe('green')
    expect(getWorkflowTheme(workflowMeta, 'Waiting')).toBe('amber')
    expect(getWorkflowTheme(workflowMeta, 'Refused')).toBe('red')
    expect(getWorkflowTheme(workflowMeta, 'Fresh')).toBe('blue')
    const info = { workflow_state_styles: { S: 'Info' } }
    expect(getWorkflowTheme(info, 'S')).toBe('blue')
  })

  it('is gray for a state with no style, and for no meta', () => {
    expect(getWorkflowTheme(workflowMeta, 'Other')).toBe('gray')
    expect(getWorkflowTheme(null, 'Approved')).toBe('gray')
  })
})

describe('list status theme', () => {
  it('colours the workflow state field from the style, not from the words', () => {
    const theme = (value) =>
      getListStatusTheme(workflowMeta, 'workflow_state', value)
    expect(theme('Approved')).toBe('green')
    expect(theme('Open')).toBe('gray')
  })

  it("takes the status field's colour from a Document States row first", () => {
    const states = [
      { title: 'Open', color: 'Green' },
      { title: 'Stuck', color: 'Pink' },
    ]
    const meta = { fields, states }
    expect(getListStatusTheme(meta, 'status', 'Open')).toBe('green')
    expect(getListStatusTheme(meta, 'status', 'Stuck')).toBe('red')
  })

  it("falls back to desk v1's word map", () => {
    const theme = (value) => getListStatusTheme({ fields }, 'status', value)
    expect(theme('Pending')).toBe('amber')
    expect(theme('Not Approved')).toBe('amber')
    expect(theme('Open')).toBe('red')
    expect(theme('Completed')).toBe('green')
    expect(theme('Submitted')).toBe('blue')
    expect(theme('Draft')).toBe('gray')
  })

  it('is null for any other column, an empty value, and a Link status', () => {
    expect(getListStatusTheme({}, 'priority', 'High')).toBeNull()
    expect(getListStatusTheme({ fields }, 'status', '')).toBeNull()
    expect(getListStatusTheme({ fields }, 'status', null)).toBeNull()
    const link = { fields: [{ fieldname: 'status', fieldtype: 'Link' }] }
    expect(getListStatusTheme(link, 'status', 'Open')).toBeNull()
    expect(getListStatusTheme({}, 'status', 'Open')).toBeNull()
  })
})

describe('status meta from getdoctype', () => {
  it('reads the workflow state field and styles from __workflow_docs', () => {
    const meta = {
      fields,
      states: [{ title: 'Open', color: 'Blue' }],
      __workflow_docs: [
        { doctype: 'Workflow', workflow_state_field: 'approval' },
        { doctype: 'Workflow', workflow_state_field: 'other_state' },
        { doctype: 'Workflow State', name: 'Approved', style: 'Success' },
        { doctype: 'Workflow State', name: 'Draft' },
      ],
    }
    expect(getStatusMeta(meta)).toEqual({
      fields,
      states: [{ title: 'Open', color: 'Blue' }],
      workflow_state_field: 'approval',
      workflow_state_styles: { Approved: 'Success' },
    })
  })

  it('has no workflow state field without a workflow, and none for no meta', () => {
    expect(getStatusMeta({ fields })).toMatchObject({
      workflow_state_field: null,
      workflow_state_styles: {},
    })
    expect(getStatusMeta(null)).toBeNull()
  })
})
