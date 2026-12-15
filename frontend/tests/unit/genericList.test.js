import {
  getAllowedViews,
  getBulkActionOptions,
  getCell,
  getCommentCount,
  getTitleKey,
  getGroupedRows,
  getJsonList,
  getColumnField,
  getContactKind,
  getColumnWidth,
  getListColumns,
  getOrderBy,
  getSort,
  getSplitFields,
  getViewSplitFields,
  getTags,
  getEmptyState,
  withStandardUserFields,
} from '@/utils/genericList'

// a submittable doctype with no CRM code: title and image fields, no status field
const meta = {
  name: 'Vendor Contract',
  title_field: 'contract_title',
  image_field: 'logo',
  is_submittable: 1,
}
const linkTitles = { 'Supplier::SUP-0001': 'Acme Supplies' }

function cell(column, record, options = { meta, linkTitles }) {
  return getCell(column, record, options)
}

describe('generic list cells', () => {
  it("shows a masked field's placeholder as plain text, with no format", () => {
    const column = { key: 'contract_value', type: 'Currency' }
    const masked = { ...meta, masked_fields: ['contract_value'] }
    const formatters = { Currency: () => '₹ 0.00' }
    expect(
      cell(
        column,
        { contract_value: 'XXXXXXXX' },
        { meta: masked, formatters },
      ),
    ).toMatchObject({ kind: 'text', label: 'XXXXXXXX', masked: true })
  })

  it('shows a Text Editor value as plain text, running nothing in it', () => {
    const html =
      '<p>Pricing for <b>40</b> seats<img src=x onerror="window.hit=1"></p>'
    const column = { key: 'description', type: 'Text Editor' }
    expect(cell(column, { description: html })).toMatchObject({
      kind: 'text',
      label: 'Pricing for 40 seats',
    })
    expect(window.hit).toBeUndefined()
  })

  it('shows the title field with the image as avatar', () => {
    const record = { contract_title: 'Paper', logo: '/files/paper.png' }
    expect(cell({ key: 'contract_title', type: 'Data' }, record)).toMatchObject(
      {
        kind: 'title',
        label: 'Paper',
        image: '/files/paper.png',
        showAvatar: true,
      },
    )
  })

  it('shows Name as the title when there is no title field', () => {
    const options = { meta: { name: 'Site Visit' } }
    const result = cell(
      { key: 'name', type: 'Data' },
      { name: 'SV-1' },
      options,
    )
    expect(result).toMatchObject({
      kind: 'title',
      label: 'SV-1',
      showAvatar: false,
    })
  })

  it('shows the field a name is made from as the title, with the logo', () => {
    const meta = {
      name: 'CRM Organization',
      autoname: 'field:organization_name',
      image_field: 'organization_logo',
    }
    const record = {
      name: 'Acme',
      organization_name: 'Acme',
      organization_logo: '/files/acme.png',
    }
    const column = { key: 'organization_name', type: 'Data' }
    expect(cell(column, record, { meta })).toMatchObject({
      kind: 'title',
      label: 'Acme',
      image: '/files/acme.png',
      showAvatar: true,
    })
    expect(getTitleKey({ ...meta, title_field: 'website' })).toBe('website')
    expect(getTitleKey({ autoname: 'hash' })).toBe('name')
  })

  it('shows a Link as its title, and keeps its name for click-to-filter', () => {
    const column = { key: 'supplier', type: 'Link', options: 'Supplier' }
    expect(cell(column, { supplier: 'SUP-0001' })).toMatchObject({
      label: 'Acme Supplies',
      value: 'SUP-0001',
    })
    expect(cell(column, { supplier: 'SUP-0002' }).label).toBe('SUP-0002')
  })

  it('shows a Select as plain text', () => {
    const column = { key: 'kind', type: 'Select' }
    expect(cell(column, { kind: 'Large' })).toMatchObject({
      kind: 'text',
      label: 'Large',
    })
  })

  it('shows a Date as an absolute date', () => {
    window.sysdefaults = { date_format: 'dd-mm-yyyy', time_format: 'HH:mm' }
    const column = { key: 'starts_on', type: 'Date' }
    expect(cell(column, { starts_on: '2026-11-26' }).label).toBe('26-11-2026')
  })

  it('shows the docstatus as a Draft, Submitted or Cancelled badge', () => {
    const column = { key: 'docstatus', type: 'Int' }
    const labels = [0, 1, 2].map((docstatus) => cell(column, { docstatus }))
    expect(labels.map((c) => [c.kind, c.label, c.theme])).toEqual([
      ['status', 'Draft', 'gray'],
      ['status', 'Submitted', 'blue'],
      ['status', 'Cancelled', 'red'],
    ])
  })

  it("colours a submittable doctype's own status by its docstatus", () => {
    const column = { key: 'status', type: 'Select' }
    expect(cell(column, { status: 'Paid', docstatus: 1 })).toMatchObject({
      kind: 'status',
      label: 'Paid',
      theme: 'blue',
    })
  })

  it("colours a plain doctype's Select status and workflow state from meta", () => {
    const options = {
      meta: {
        name: 'Site Visit',
        fields: [
          { fieldname: 'status', fieldtype: 'Select' },
          { fieldname: 'approval', fieldtype: 'Link' },
        ],
        __workflow_docs: [
          { doctype: 'Workflow', workflow_state_field: 'approval' },
          { doctype: 'Workflow State', name: 'Approved', style: 'Success' },
        ],
      },
    }
    const status = { key: 'status', type: 'Select' }
    const approval = { key: 'approval', type: 'Link' }
    expect(cell(status, { status: 'Completed' }, options)).toMatchObject({
      kind: 'status',
      label: 'Completed',
      theme: 'green',
    })
    expect(cell(approval, { approval: 'Approved' }, options)).toMatchObject({
      kind: 'status',
      label: 'Approved',
      theme: 'green',
    })
    expect(cell(status, { status: '' }, options).kind).toBe('text')
  })

  it('keeps a Link status as text', () => {
    const options = {
      meta: { fields: [{ fieldname: 'status', fieldtype: 'Link' }] },
    }
    const column = { key: 'status', type: 'Link', options: 'Visit Status' }
    expect(cell(column, { status: 'Open' }, options).kind).toBe('text')
  })

  it('draws a Link status with coloured statuses as a dot and its label', () => {
    const options = { statusColors: { Open: 'red', New: '#ff0000' } }
    const column = { key: 'status', type: 'Link', options: 'Lead Status' }
    expect(cell(column, { status: 'Open' }, options)).toMatchObject({
      kind: 'statusDot',
      color: 'red',
      label: 'Open',
      value: 'Open',
    })
    // a status with no colour still draws its dot, in the text colour
    expect(cell(column, { status: 'Lost' }, options)).toMatchObject({
      kind: 'statusDot',
      color: null,
    })
    expect(cell(column, { status: '' }, options).kind).toBe('text')
  })

  it("draws a doctype's SLA fields as the record page does", () => {
    const slaMeta = {
      fields: [
        { fieldname: 'sla_status', fieldtype: 'Select' },
        { fieldname: 'response_by', fieldtype: 'Datetime' },
      ],
    }
    const record = {
      sla_status: 'Fulfilled',
      response_by: '2026-12-07 11:00:00',
      first_response_time: 5400,
      first_responded_on: '2026-12-07 10:30:00',
    }
    const draw = (key, type, options = { meta: slaMeta }) =>
      cell({ key, type }, record, options)
    expect(draw('sla_status', 'Select').kind).toBe('sla')
    expect(draw('response_by', 'Datetime').kind).toBe('timestamp')
    expect(draw('first_responded_on', 'Datetime').kind).toBe('timestamp')
    expect(draw('first_response_time', 'Duration')).toMatchObject({
      label: '1h 30m',
      tooltip: expect.stringContaining('2026'),
    })
    expect(cell({ key: 'sla_status' }, {}, { meta: slaMeta }).kind).toBe('text')
    // without the SLA fields they are plain fields
    expect(draw('sla_status', 'Select', { meta }).kind).toBe('text')
    expect(draw('response_by', 'Datetime', { meta }).kind).toBe('text')
  })

  it('draws a User link with its avatar and a URL as its host', () => {
    const titles = { 'User::ann@x.com': 'Ann Lee' }
    const user = { key: 'owner_user', type: 'Link', options: 'User' }
    expect(
      cell(user, { owner_user: 'ann@x.com' }, { linkTitles: titles }),
    ).toMatchObject({ kind: 'user', label: 'Ann Lee', value: 'ann@x.com' })
    expect(cell(user, { owner_user: '' }).kind).toBe('text')
    const url = { key: 'site', type: 'Data', options: 'URL' }
    expect(cell(url, { site: 'https://www.acme.com/' })).toMatchObject({
      kind: 'url',
      label: 'acme.com',
    })
  })

  it('draws assignees, tags and the comment count', () => {
    const assign = cell(
      { key: '_assign', type: 'Text' },
      {
        _assign: '["a@x.com", "b@x.com"]',
      },
    )
    expect(assign).toMatchObject({
      kind: 'avatars',
      users: ['a@x.com', 'b@x.com'],
      value: '["a@x.com", "b@x.com"]',
    })
    const tags = cell(
      { key: '_user_tags', type: 'Data' },
      {
        _user_tags: ',vip, hot',
      },
    )
    expect(tags).toMatchObject({ kind: 'tags', tags: ['vip', 'hot'] })
    const comments = (value) =>
      cell({ key: '_comments', type: 'Text' }, { _comments: value }).label
    expect(comments('[{"name": "c1"}, {"name": "c2"}]')).toBe('2')
    expect(comments(JSON.stringify(Array(100).fill({})))).toBe('99+')
    expect(comments(null)).toBe('')
    const counted = cell(
      { key: '_comments', type: 'Text' },
      { _comment_count: 3 },
    )
    expect(counted).toMatchObject({ kind: 'comments', label: '3' })
  })

  it('reads broken JSON lists as empty', () => {
    expect(getJsonList('not json')).toEqual([])
    expect(getJsonList('{"a": 1}')).toEqual([])
    expect(getJsonList('["a@x.com", 3, ""]')).toEqual(['a@x.com'])
    expect(getCommentCount('[')).toBe('')
    expect(getTags(null)).toEqual([])
  })

  it('draws Email and Phone values as text with their field, never as links', () => {
    const fields = [
      { fieldname: 'email', fieldtype: 'Data', options: 'Email' },
      { fieldname: 'mobile', fieldtype: 'Data', options: 'Phone' },
      { fieldname: 'phone', fieldtype: 'Phone' },
    ]
    const options = { meta: { fields } }
    const cellOf = (key, value) =>
      cell({ key, type: 'Data' }, { [key]: value }, options)
    expect(cellOf('email', 'a@x.com')).toEqual({
      kind: 'email',
      value: 'a@x.com',
      label: 'a@x.com',
      field: fields[0],
    })
    expect(cellOf('mobile', '+91 98765 43210')).toMatchObject({
      kind: 'phone',
      label: '+91 98765 43210',
      field: fields[1],
    })
    expect(cellOf('phone', '123').kind).toBe('phone')
    expect(cellOf('email', '').kind).toBe('text')
    expect(cellOf('email', 'a@x.com')).not.toHaveProperty('href')
    expect(cellOf('phone', '123')).not.toHaveProperty('href')
  })

  it('makes the field from the column when meta has no field', () => {
    const column = { key: 'e', type: 'Data', options: 'Email', label: 'E' }
    expect(getColumnField(column, null)).toEqual({
      fieldname: 'e',
      fieldtype: 'Data',
      options: 'Email',
      label: 'E',
    })
    const kindOf = (column) => getContactKind(getColumnField(column, null))
    expect(kindOf(column)).toBe('email')
    expect(kindOf({ key: 'p', type: 'Phone' })).toBe('phone')
    expect(kindOf({ key: 'n', type: 'Data' })).toBeNull()
  })

  it('has Check, Rating, like and timestamp cells', () => {
    const kinds = [
      [{ key: 'active', type: 'Check' }, { active: 1 }],
      [{ key: 'score', type: 'Rating' }, { score: 0.6 }],
      [{ key: '_liked_by', type: 'Data' }, { _liked_by: '[]' }],
      [
        { key: 'modified', type: 'Datetime' },
        { modified: '2026-11-26 10:00:00' },
      ],
      [
        { key: 'creation', type: 'Datetime' },
        { creation: '2026-11-26 10:00:00' },
      ],
    ].map(([column, record]) => cell(column, record).kind)
    expect(kinds).toEqual(['check', 'rating', 'like', 'timestamp', 'timestamp'])
  })

  it('formats numbers with the meta formatters', () => {
    const formatters = { Currency: (key, record) => `₹ ${record[key]}.00` }
    const column = { key: 'amount', type: 'Currency' }
    const result = cell(column, { amount: 5 }, { meta, formatters })
    expect(result.label).toBe('₹ 5.00')
  })
})

describe('generic group by', () => {
  it('groups records by Link title, with empty values last', () => {
    const records = [
      { name: 'A', supplier: 'SUP-0001' },
      { name: 'B', supplier: '' },
      { name: 'C', supplier: 'SUP-0001' },
    ]
    const groups = getGroupedRows(
      records,
      { label: 'Supplier', fieldname: 'supplier', options: ['SUP-0001', ''] },
      {
        fields: [
          { fieldname: 'supplier', fieldtype: 'Link', options: 'Supplier' },
        ],
        linkTitles,
      },
    )
    expect(groups.map((g) => [g.group, g.rows.map((r) => r.name)])).toEqual([
      ['Acme Supplies', ['A', 'C']],
      [' ', ['B']],
    ])
  })
})

describe('generic views and actions', () => {
  const select = { fieldname: 'kind', fieldtype: 'Select' }
  const link = { fieldname: 'supplier', fieldtype: 'Link' }
  const data = { fieldname: 'notes', fieldtype: 'Data' }

  it('offers Kanban only with a Select or Link field', () => {
    expect(getAllowedViews([select])).toContain('kanban')
    expect(getAllowedViews([link])).toContain('kanban')
    expect(getAllowedViews([data])).toEqual(['list', 'group_by'])
  })

  it('picks split fields from Select and Link fields that show', () => {
    const hidden = { ...link, fieldname: 'old_supplier', hidden: 1 }
    expect(getSplitFields([select, link, data, hidden])).toEqual([select, link])
  })

  it('offers Group by the standard User links, which no meta lists', () => {
    // a new Group By view groups by owner (#4121)
    const fieldnames = getViewSplitFields([select, link, data], 'group_by').map(
      (f) => f.fieldname,
    )
    expect(fieldnames).toEqual(['kind', 'supplier', 'owner', 'modified_by'])
    // Kanban keeps the meta fields: a card cannot move to another owner
    expect(getViewSplitFields([select, link, data], 'kanban')).toEqual([
      select,
      link,
    ])
  })

  it('groups a page by owner, with the user names as group titles', () => {
    const fields = withStandardUserFields([select])
    const owner = fields.find((f) => f.fieldname === 'owner')
    expect(owner).toMatchObject({ fieldtype: 'Link', options: 'User' })
    const records = [
      { name: 'A', owner: 'ana@example.com' },
      { name: 'B', owner: 'raj@example.com' },
    ]
    const groups = getGroupedRows(
      records,
      { label: owner.label, fieldname: 'owner', options: ['ana@example.com'] },
      { fields, linkTitles: { 'User::ana@example.com': 'Ana Rao' } },
    )
    expect(groups.map((g) => [g.group, g.rows.map((r) => r.name)])).toEqual([
      ['Ana Rao', ['A']],
    ])
  })

  it('gates bulk actions by permission', () => {
    expect(getBulkActionOptions({ export: true })).toEqual({
      hideEdit: true,
      hideAssign: true,
      hideDelete: true,
      showExport: true,
      showSubmit: false,
      showCancel: false,
    })
    const all = { write: 1, delete: 1, export: 1, submit: 1, cancel: 1 }
    // a list script's bulkEdit: false drops Edit and Assign To, not the rest
    expect(getBulkActionOptions(all, false)).toMatchObject({
      hideEdit: true,
      hideAssign: true,
      hideDelete: false,
      showExport: true,
    })
    expect(getBulkActionOptions(all)).toEqual({
      hideEdit: false,
      hideAssign: false,
      hideDelete: false,
      showExport: true,
      showSubmit: true,
      showCancel: true,
    })
  })
})

describe('shared List adapters', () => {
  it("maps CRM columns to the List's, right-aligning the last", () => {
    const columns = getListColumns([
      { key: 'contract_title', label: 'Title', width: '12rem' },
      { key: 'modified', label: 'Last Modified' },
    ])
    expect(columns).toEqual([
      {
        fieldname: 'contract_title',
        label: 'Title',
        width: '12rem',
        align: 'left',
      },
      {
        fieldname: 'modified',
        label: 'Last Modified',
        width: undefined,
        align: 'right',
      },
    ])
  })

  it('draws the Like column at one width, with no sort or resize', () => {
    const [like, modified] = getListColumns([
      { key: '_liked_by', label: 'Like', width: '120px' },
      { key: 'modified', label: 'Last Modified' },
    ])
    expect(like).toMatchObject({
      sortable: false,
      resizable: false,
      width: '32px',
    })
    expect(modified).not.toHaveProperty('sortable')
    expect(modified).not.toHaveProperty('resizable')
  })

  it('turns an order_by into a sort and back', () => {
    expect(getSort('modified desc')).toEqual([
      { fieldname: 'modified', direction: 'desc' },
    ])
    expect(getSort('title ASC, creation desc')).toEqual([
      { fieldname: 'title', direction: 'asc' },
      { fieldname: 'creation', direction: 'desc' },
    ])
    expect(getSort('')).toEqual([])
    expect(getOrderBy([{ fieldname: 'title', direction: 'asc' }])).toBe(
      'title asc',
    )
  })
})

describe('generic list column widths', () => {
  it('widens a view width to fit its header, and keeps a dragged one', () => {
    // 19 letters: 0.45rem each plus 2.5rem, rounded up to half a rem
    expect(getColumnWidth('9rem', 'First Response Time')).toBe('11.5rem')
    expect(getColumnWidth('12rem', 'First Response Time')).toBe('12rem')
    expect(getColumnWidth('80px', 'First Response Time')).toBe('80px')
    expect(getColumnWidth(undefined, 'Status')).toBeUndefined()
  })
})

describe('generic list empty state', () => {
  it("takes the list script's text, docs link and icon", () => {
    const own = {
      title: 'No leads yet',
      description: 'A lead is someone who might buy from you.',
      docsLink: 'https://docs.frappe.io/crm/lead',
      icon: 'users',
    }
    expect(getEmptyState('CRM Lead', { description: 'x' }, own)).toEqual(own)
  })

  it("falls back to the doctype's description", () => {
    expect(getEmptyState('Site Visit', { description: 'Visits.' })).toEqual({
      title: 'No Site Visit yet',
      description: 'Visits.',
      docsLink: '',
      icon: 'file-text',
    })
  })
})
