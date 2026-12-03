import { getPhoneRowParts } from '@/utils/genericListPhone'
import {
  getGenericRailRow,
  getRailQuickFilter,
  getRailRow,
  getSortSummary,
} from '@/utils/splitRail'

const modified = { label: '2 Dec 2026, 10:00 am', timeAgo: '2 hours ago' }
const assignees = [{ name: 'asha@example.com', label: 'Asha Verma' }]

describe('a lead in the split rail', () => {
  const lead = {
    name: 'CRM-LEAD-2026-00011',
    lead_name: {
      label: 'Mira Kapoor',
      image: '/mira.png',
      image_label: 'Mira',
    },
    organization: 'Northwind',
    status: { label: 'Contacted', color: 'text-ink-amber-3' },
    modified,
    _assign: assignees,
  }

  it('draws the name, status, organization, time and assignees', () => {
    expect(getRailRow('CRM Lead', lead)).toEqual({
      name: 'CRM-LEAD-2026-00011',
      title: 'Mira Kapoor',
      avatar: { image: '/mira.png', label: 'Mira' },
      status: { label: 'Contacted', color: 'text-ink-amber-3' },
      details: ['Northwind'],
      time: modified,
      assignees,
    })
  })

  it('falls back to the organization, then the id, for a title', () => {
    const unnamed = { ...lead, lead_name: { label: '' } }
    expect(getRailRow('CRM Lead', unnamed).title).toBe('Northwind')
    expect(getRailRow('CRM Lead', unnamed).avatar.label).toBe('Northwind')
    expect(getRailRow('CRM Lead', unnamed).details).toEqual([])
    expect(getRailRow('CRM Lead', { ...unnamed, organization: '' }).title).toBe(
      'CRM-LEAD-2026-00011',
    )
  })

  it('has nothing more to draw for a lead with only an id', () => {
    const bare = getRailRow('CRM Lead', { name: 'L-1' })
    expect(bare.details).toEqual([])
    expect(bare.assignees).toEqual([])
    expect(bare.status).toEqual({ label: '', color: '' })
    expect(bare.time).toEqual({ label: '', timeAgo: '' })
  })
})

describe('a deal in the split rail', () => {
  const deal = {
    name: 'CRM-DEAL-2026-00004',
    organization: { label: 'Northwind', logo: '/northwind.png' },
    status: { label: 'Negotiation', color: 'text-ink-blue-3' },
    deal_value: 48000,
    currency: 'USD',
    first_name: 'Mira',
    last_name: 'Kapoor',
    modified,
    _assign: [],
  }
  const formatValue = (row) => `$${row.deal_value}`

  it('draws the organization, then the value and the primary contact', () => {
    expect(getRailRow('CRM Deal', deal, { formatValue })).toEqual({
      name: 'CRM-DEAL-2026-00004',
      title: 'Northwind',
      avatar: { image: '/northwind.png', label: 'Northwind' },
      status: { label: 'Negotiation', color: 'text-ink-blue-3' },
      details: ['$48000', 'Mira Kapoor'],
      time: modified,
      assignees: [],
    })
  })

  it('leaves out a zero value and a missing contact', () => {
    const row = { ...deal, deal_value: 0, first_name: '', last_name: null }
    expect(getRailRow('CRM Deal', row, { formatValue }).details).toEqual([])
  })

  it('keeps a value its list column already formatted', () => {
    const row = { ...deal, deal_value: '$ 48,000.00' }
    expect(getRailRow('CRM Deal', row, { formatValue }).details[0]).toBe(
      '$ 48,000.00',
    )
  })

  it('names the contact by email when the deal holds no name', () => {
    const row = { ...deal, first_name: '', last_name: '', email: 'mira@x.io' }
    expect(getRailRow('CRM Deal', row, { formatValue }).details[1]).toBe(
      'mira@x.io',
    )
  })

  it('is titled by its contact when it has no organization', () => {
    const row = getRailRow(
      'CRM Deal',
      { ...deal, organization: { label: null } },
      { formatValue },
    )
    expect(row.title).toBe('Mira Kapoor')
    expect(row.details).toEqual(['$48000'])
  })
})

describe('a generic record in the split rail', () => {
  const columns = [
    { key: 'subject', type: 'Data' },
    { key: 'status', type: 'Select' },
    { key: 'customer', type: 'Link', options: 'Customer' },
    { key: 'visit_date', type: 'Data' },
    { key: 'notes', type: 'Text Editor' },
    { key: 'modified', type: 'Datetime' },
  ]
  const meta = { title_field: 'subject' }
  const record = {
    name: 'SV-0001',
    subject: 'Pune plant walk-through',
    status: 'Open',
    customer: 'CUST-1',
    visit_date: 'Thursday',
    modified: '2026-12-02 10:00:00',
    _assign: '["asha@example.com", "rohan@example.com"]',
  }
  const options = {
    cellOptions: {
      meta,
      linkTitles: { 'Customer::CUST-1': 'Greenleaf Foods' },
    },
    getUser: (id) =>
      id === 'asha@example.com'
        ? { full_name: 'Asha Verma', user_image: '/asha.png' }
        : null,
    formatTime: (value) => ({ label: value, timeAgo: '2 hours ago' }),
  }
  const row = (rec = record, opts = options, cols = columns, m = meta) =>
    getGenericRailRow(rec, getPhoneRowParts(cols, m), opts)

  it('draws the title, status, first columns, time and assignees', () => {
    expect(row()).toEqual({
      name: 'SV-0001',
      title: 'Pune plant walk-through',
      avatar: null,
      status: { label: 'Open', color: '!text-blue-600' },
      details: ['Greenleaf Foods · Thursday'],
      time: { label: '2026-12-02 10:00:00', timeAgo: '2 hours ago' },
      assignees: [
        { name: 'asha@example.com', label: 'Asha Verma', image: '/asha.png' },
        {
          name: 'rohan@example.com',
          label: 'rohan@example.com',
          image: undefined,
        },
      ],
    })
  })

  it('has an avatar only when the doctype has an image field', () => {
    const withImage = { ...meta, image_field: 'photo' }
    const drawn = row(
      { ...record, photo: '/plant.png' },
      { ...options, cellOptions: { meta: withImage } },
      columns,
      withImage,
    )
    expect(drawn.avatar).toEqual({
      image: '/plant.png',
      label: 'Pune plant walk-through',
    })
  })

  it('has no status when the view has no status column', () => {
    const drawn = row(
      record,
      options,
      columns.filter((c) => c.key !== 'status'),
    )
    expect(drawn.status).toEqual({ label: '', color: '' })
  })

  it('reads the time from modified when the view has no time column', () => {
    const drawn = row(
      record,
      options,
      columns.filter((c) => c.key !== 'modified'),
    )
    expect(drawn.time.timeAgo).toBe('2 hours ago')
  })

  it('shows a rich text title as plain text', () => {
    const parts = { ...getPhoneRowParts([], {}), titleKey: 'description' }
    const row = getGenericRailRow(
      { name: 'T-1', description: '<p>Call <b>Ananya</b></p>' },
      parts,
    )
    expect(row.title).toBe('Call Ananya')
  })

  it('falls back to the name when a rich text title has no text', () => {
    const parts = { ...getPhoneRowParts([], {}), titleKey: 'description' }
    const title = (description) =>
      getGenericRailRow({ name: 'T-2', description }, parts).title
    expect(title('<p></p>')).toBe('T-2')
    expect(title('<p><img src="x.png"></p>')).toBe('T-2')
    expect(title('<p>Tom &amp; Jerry&nbsp;call</p>')).toBe('Tom & Jerry call')
  })

  it('falls back to the name, no line, no time and nobody', () => {
    expect(
      getGenericRailRow({ name: 'SV-0002' }, getPhoneRowParts([], {})),
    ).toEqual({
      name: 'SV-0002',
      title: 'SV-0002',
      avatar: null,
      status: { label: '', color: '' },
      details: [],
      time: { label: '', timeAgo: '' },
      assignees: [],
    })
  })

  it("uses a list script's format for a column", () => {
    const scriptColumns = [
      { fieldname: 'visit_date', format: () => 'Thu, 3:00 pm' },
    ]
    expect(row(record, { ...options, scriptColumns }).details).toEqual([
      'Greenleaf Foods · Thu, 3:00 pm',
    ])
  })
})

describe('the rail quick filter', () => {
  const status = { fieldname: 'status', fieldtype: 'Select' }
  const email = { fieldname: 'email_id', fieldtype: 'Data' }
  const name = { fieldname: 'name', fieldtype: 'Link' }

  it('is the first free-text field of the set', () => {
    expect(getRailQuickFilter([status, email, name])).toEqual([email])
    expect(getRailQuickFilter([status, name])).toEqual([name])
  })

  it('falls back to the first field, and to none', () => {
    expect(getRailQuickFilter([status])).toEqual([status])
    expect(getRailQuickFilter([])).toEqual([])
    expect(getRailQuickFilter()).toEqual([])
  })
})

describe('the sort summary', () => {
  const fields = [{ fieldname: 'creation', label: 'Created On' }]

  it("names each sort's field and direction", () => {
    expect(
      getSortSummary([{ fieldname: 'creation', direction: 'desc' }], fields),
    ).toEqual([{ label: 'Created On', direction: 'desc' }])
  })

  it('falls back to the fieldname for a field it does not know', () => {
    expect(
      getSortSummary([{ fieldname: 'idx', direction: 'asc' }], fields),
    ).toEqual([{ label: 'idx', direction: 'asc' }])
  })

  it('is empty without a sort', () => {
    expect(getSortSummary()).toEqual([])
  })
})
