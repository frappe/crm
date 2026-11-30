import {
  getActionGroups,
  getFormattedText,
  getPhoneLine,
  getPhoneRowActions,
  getPhoneRowParts,
  getPhoneStatus,
  getPhoneTitle,
  getStatusTheme,
  moveKanbanCard,
} from '@/utils/genericListPhone'

const leadColumns = [
  { key: 'name', label: 'Name', type: 'Data' },
  { key: 'job_title', label: 'Job Title', type: 'Data' },
  { key: 'status', label: 'Status', type: 'Select' },
  { key: 'company_name', label: 'Organization', type: 'Data' },
  { key: 'territory', label: 'Territory', type: 'Link', options: 'Territory' },
  { key: 'modified', label: 'Last Modified', type: 'Datetime' },
]
const leadMeta = { name: 'Lead', title_field: 'title', image_field: 'image' }

describe('phone row parts', () => {
  it('takes the title field, the status, the time and the next two columns', () => {
    const parts = getPhoneRowParts(leadColumns, leadMeta)
    expect(parts.titleKey).toBe('title')
    expect(parts.status.key).toBe('status')
    expect(parts.time.key).toBe('modified')
    expect(parts.line.map((c) => c.key)).toEqual(['job_title', 'company_name'])
  })

  it('uses the name as title and leaves it out of the line', () => {
    const parts = getPhoneRowParts(leadColumns, { name: 'Note' })
    expect(parts.titleKey).toBe('name')
    expect(parts.line.map((c) => c.key)).toEqual(['job_title', 'company_name'])
  })

  it('skips likes, checks and ratings in the line', () => {
    const columns = [
      { key: 'subject', type: 'Data' },
      { key: '_liked_by', type: 'Data' },
      { key: 'is_urgent', type: 'Check' },
      { key: 'score', type: 'Rating' },
      { key: 'owner', type: 'Link', options: 'User' },
    ]
    const parts = getPhoneRowParts(columns, { title_field: 'subject' })
    expect(parts.line.map((c) => c.key)).toEqual(['owner'])
    expect(parts.status).toBeNull()
    expect(parts.time).toBeNull()
  })

  it('shows the docstatus of a submittable doctype with no status column', () => {
    const parts = getPhoneRowParts([{ key: 'name' }], { is_submittable: 1 })
    expect(parts.status.key).toBe('docstatus')
    expect(getPhoneStatus({ docstatus: 1 }, parts.status)).toEqual({
      label: 'Submitted',
      theme: 'blue',
    })
  })
})

describe('phone row values', () => {
  const record = {
    name: 'CRM-LEAD-0001',
    title: 'Acme',
    job_title: 'CEO',
    company_name: '',
    territory: 'IN',
    status: 'Converted',
  }
  const options = { linkTitles: { 'Territory::IN': 'India' } }

  it('reads the title, else the name', () => {
    const parts = getPhoneRowParts(leadColumns, leadMeta)
    expect(getPhoneTitle(record, parts)).toBe('Acme')
    expect(getPhoneTitle({ name: 'X-1' }, parts)).toBe('X-1')
  })

  it('joins the shown values and drops empty ones', () => {
    const columns = [leadColumns[1], leadColumns[3], leadColumns[4]]
    expect(getPhoneLine(record, columns, options)).toBe('CEO · India')
  })

  it('colors a status by its word', () => {
    expect(getPhoneStatus(record, leadColumns[2])).toEqual({
      label: 'Converted',
      theme: 'green',
    })
    expect(getPhoneStatus({ status: '' }, leadColumns[2])).toBeNull()
    expect(getPhoneStatus(record, null)).toBeNull()
    expect(getStatusTheme('Cancelled')).toBe('red')
    expect(getStatusTheme('Open')).toBe('blue')
    expect(getStatusTheme('Something else')).toBe('gray')
  })
})

function fail() {
  throw new Error('script bug')
}

describe('list script columns on a phone row', () => {
  const record = {
    name: 'O-1',
    title: 'acme',
    email: 'a@acme.in',
    status: 'Open',
  }
  const columns = [{ key: 'email', type: 'Data' }]
  const parts = { titleKey: 'title' }
  const scriptColumns = [
    { fieldname: 'title', format: (value) => value.toUpperCase() },
    { fieldname: 'email', format: (value, row) => `${row.name}: ${value}` },
    { fieldname: 'status', format: (value) => `● ${value}` },
    { fieldname: 'website', component: {} },
  ]

  it('formats the title, the line and the status label', () => {
    expect(getPhoneTitle(record, parts, scriptColumns)).toBe('ACME')
    expect(getPhoneLine(record, columns, {}, scriptColumns)).toBe(
      'O-1: a@acme.in',
    )
    expect(
      getPhoneStatus(
        record,
        { key: 'status', type: 'Select' },
        {},
        scriptColumns,
      ),
    ).toEqual({ label: '● Open', theme: 'blue' })
  })

  it('shows the plain value for a component column or a failing format', () => {
    vi.spyOn(console, 'error').mockImplementation(() => {})
    expect(getFormattedText(scriptColumns, 'website', record)).toBeUndefined()
    const failing = [{ fieldname: 'email', format: fail }]
    expect(getPhoneLine(record, columns, {}, failing)).toBe('a@acme.in')
  })
})

describe('phone row actions', () => {
  it('keeps the actions whose condition passes, and hides one that throws', () => {
    vi.spyOn(console, 'error').mockImplementation(() => {})
    const onClick = vi.fn()
    const actions = getPhoneRowActions(
      [
        {
          label: 'Close',
          icon: 'check',
          onClick,
          condition: (row) => row.open,
        },
        { label: 'Always', onClick },
        { label: 'Broken', condition: fail },
      ],
      { name: 'O-1', open: false },
    )
    expect(actions.map((a) => a.label)).toEqual(['Always'])
    actions[0].onClick()
    expect(onClick).toHaveBeenCalledWith({ name: 'O-1', open: false })
  })

  it('draws a runtime icon from the sprite', () => {
    const [action] = getPhoneRowActions([{ label: 'Close', icon: 'check' }], {})
    expect(typeof action.icon).toBe('function')
  })
})

describe('header action groups', () => {
  it('puts plain actions first, then one group per action group', () => {
    const run = vi.fn()
    const groups = getActionGroups([
      { label: 'Sync', onClick: run },
      { group: 'Export', items: [{ label: 'CSV', onClick: run }] },
      {
        group: true,
        buttonLabel: 'Tools',
        options: [{ label: 'Dedupe', onClick: run }],
      },
    ])
    expect(groups.map((g) => g.group)).toEqual(['Actions', 'Export', 'Tools'])
    expect(groups[1].options[0].label).toBe('CSV')
    groups[2].options[0].onClick()
    expect(run).toHaveBeenCalledWith(expect.any(Function))
  })

  it('heads a menu by its label when it has no group, and merges one heading', () => {
    const run = vi.fn()
    const groups = getActionGroups([
      { label: 'Reports', items: [{ label: 'Weekly', onClick: run }] },
      { group: 'Reports', items: [{ label: 'Monthly', onClick: run }] },
    ])
    expect(groups).toHaveLength(1)
    expect(groups[0].group).toBe('Reports')
    expect(groups[0].options.map((o) => o.label)).toEqual(['Weekly', 'Monthly'])
  })

  it('has no groups for no actions', () => {
    expect(getActionGroups([])).toEqual([])
  })
})

describe('moving a kanban card', () => {
  function stages() {
    return [
      {
        column: { name: 'Open', count: 2, all_count: 2 },
        data: [{ name: 'A' }, { name: 'B' }],
      },
      { column: { name: 'Closed', count: 0, all_count: 0 }, data: [] },
    ]
  }

  it('moves the record to the top of its new stage and fixes the counts', () => {
    const board = stages()
    expect(moveKanbanCard(board, 'B', 'Closed')).toBe(true)
    expect(board[0].data.map((r) => r.name)).toEqual(['A'])
    expect(board[1].data.map((r) => r.name)).toEqual(['B'])
    expect(board[0].column.all_count).toBe(1)
    expect(board[1].column.count).toBe(1)
  })

  it('does nothing for the same stage or an unknown one', () => {
    const board = stages()
    expect(moveKanbanCard(board, 'A', 'Open')).toBe(false)
    expect(moveKanbanCard(board, 'A', 'Nowhere')).toBe(false)
    expect(board[0].data).toHaveLength(2)
  })
})
