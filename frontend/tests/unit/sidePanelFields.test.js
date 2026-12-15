// The side panel's field rules, as Lead's and Deal's panels had them before the
// field kit, and the kit nodes CRM's fields become.
import { shownField } from '@/fieldKit/shownField'
import { isSameValue, scriptErrors } from '@/fieldKit/adapter'
import { toFieldNode, withMaskedFields } from '@/fieldKit/fieldNode'

vi.mock('@/router', () => ({ default: {} }))
vi.mock('@/utils/doctypeRoutes', () => ({ getDoctypeRoute: () => null }))
vi.mock('@/composables/document', () => ({
  createDocument: vi.fn(),
  showCreateDocumentModal: { value: false },
}))
vi.mock('@/composables/fieldActions', () => ({ useFieldActions: () => ({}) }))
vi.mock('@/data/permission', () => ({ hasCreatePermission: () => true }))
vi.mock('@/fieldKit/fieldTypes', () => ({}))
const upload = vi.hoisted(() =>
  vi.fn(async () => ({ file_url: '/files/a.png' })),
)
vi.mock('@framework/ui/FileUpload', () => ({ defaultTransport: upload }))

const shown = (field, context = {}) =>
  shownField(field, { doc: {}, ...context })

describe('shownField', () => {
  const field = {
    fieldname: 'territory',
    fieldtype: 'Link',
    options: 'CRM Territory',
  }

  it("lets a script's read_only win over read_only_depends_on, and a locked field over both", () => {
    const conditional = { ...field, read_only_depends_on: 'eval:1' }
    expect(shown(conditional).read_only).toBe(true)
    const overrides = { territory: { read_only: false } }
    expect(shown(conditional, { overrides }).read_only).toBe(false)
    const lockedFields = new Set(['territory'])
    expect(shown(conditional, { overrides, lockedFields }).read_only).toBe(true)
  })

  it('never hides a read-only field with no value of its own, as desk does', () => {
    for (const fieldtype of [
      'Attachment Gallery',
      'HTML',
      'Heading',
      'Image',
      'Table',
      'Table MultiSelect',
    ])
      expect(
        shown({ fieldname: 'g', fieldtype, read_only: 1 }).visible,
        fieldtype,
      ).toBe(true)
  })

  it('hides an empty read-only field, but never a Check or a Button', () => {
    expect(shown({ ...field, read_only: 1 }).visible).toBe(false)
    expect(
      shown({ ...field, read_only: 1 }, { doc: { territory: 'India' } })
        .visible,
    ).toBe(true)
    expect(
      shown({ fieldname: 'ok', fieldtype: 'Check', read_only: 1 }).visible,
    ).toBe(true)
    expect(
      shown({ fieldname: 'go', fieldtype: 'Button', read_only: 1 }).visible,
    ).toBe(true)
  })

  it("hides by depends_on and hidden, and a script's hidden wins over both", () => {
    expect(
      shown({ ...field, depends_on: 'eval:doc.status=="Won"' }).visible,
    ).toBe(false)
    expect(shown({ ...field, hidden: 1 }).visible).toBe(false)
    const overrides = { territory: { hidden: false } }
    expect(shown({ ...field, hidden: 1 }, { overrides }).visible).toBe(true)
    expect(
      shown(field, { overrides: { territory: { hidden: true } } }).visible,
    ).toBe(false)
  })

  it('requires a field by mandatory_depends_on', () => {
    const conditional = {
      ...field,
      mandatory_depends_on: 'eval:doc.status=="Won"',
    }
    expect(shown(conditional).reqd).toBe(false)
    expect(shown(conditional, { doc: { status: 'Won' } }).reqd).toBe(true)
  })

  it('shows every field in the layout editor preview', () => {
    expect(shown({ ...field, hidden: 1 }, { preview: true }).visible).toBe(true)
  })
})

describe('toFieldNode', () => {
  const node = (field, context = {}) =>
    toFieldNode(field, { doc: {}, ...context })

  it('makes a Link to User the User picker over CRM users', () => {
    const owner = node(
      {
        fieldname: 'lead_owner',
        fieldtype: 'Link',
        options: 'User',
        label: 'Lead Owner',
      },
      { users: ['jane@a.com'] },
    )
    expect(owner).toMatchObject({
      fieldtype: 'User',
      options: 'User',
      filters: { name: ['in', ['jane@a.com']], ignore_user_type: 1 },
      linkMark: { kind: 'image', field: 'user_image' },
    })
  })

  it("turns a script's option list into labelled choices", () => {
    const status = node({
      fieldname: 'status',
      fieldtype: 'Select',
      options: [{ label: 'Open deal', value: 'Open' }, 'Won'],
    })
    expect(status.choices).toEqual([
      { label: 'Open deal', value: 'Open' },
      { label: 'Won', value: 'Won' },
    ])
    expect(status.options).toBe('Open\nWon')
  })

  it("resolves a script's filters against the record", () => {
    const industry = node(
      {
        fieldname: 'industry',
        fieldtype: 'Link',
        options: 'CRM Industry',
        link_filters: '[["CRM Industry","region","=","eval:doc.region"]]',
      },
      { doc: { region: 'Asia' } },
    )
    expect(industry.filters).toEqual({ region: ['=', 'Asia'] })
  })

  it('makes Read Only read-only, and hands a Dropdown its items', () => {
    expect(node({ fieldname: 'x', fieldtype: 'Read Only' }).readOnly).toBe(true)
    const create = () => {}
    const emails = node({
      fieldname: 'email_id',
      fieldtype: 'Dropdown',
      options: [{ value: 'a@x.com' }],
      onCreate: create,
    })
    expect(emails.options).toBeUndefined()
    expect(emails.ui.props).toMatchObject({
      items: [{ value: 'a@x.com' }],
      create,
    })
  })
})

describe('toFieldNode uploads', () => {
  it('attaches an upload to the record and its field', async () => {
    const logo = toFieldNode(
      { fieldname: 'logo', fieldtype: 'Attach Image' },
      { record: { doctype: 'CRM Deal', name: 'D-1' } },
    )
    const file = new File(['x'], 'a.png')
    await logo.ui.props.transport(file, { isPrivate: true }, {})
    expect(upload).toHaveBeenCalledWith(
      file,
      {
        isPrivate: true,
        attachTo: { doctype: 'CRM Deal', docname: 'D-1', fieldname: 'logo' },
      },
      {},
    )
  })
})

describe('adapter helpers', () => {
  it('counts empty values as the same', () => {
    expect(isSameValue(null, '')).toBe(true)
    expect(isSameValue(undefined, null)).toBe(true)
    expect(isSameValue('a', 'b')).toBe(false)
    expect(isSameValue([{ tag: 'a' }], [{ tag: 'a' }])).toBe(true)
  })

  it('reads the errors a script set', () => {
    expect(scriptErrors({ a: { error: 'Bad' }, b: { label: 'B' } })).toEqual({
      a: 'Bad',
    })
  })
})

describe('a masked field', () => {
  // the server sends masked and read_only, and a placeholder for the value
  const revenue = {
    fieldname: 'annual_revenue',
    fieldtype: 'Currency',
    label: 'Annual Revenue',
    masked: 1,
    read_only: 1,
  }

  it("stays read-only whatever a script's read_only says", () => {
    const overrides = { annual_revenue: { read_only: false } }
    expect(shown(revenue, { overrides }).read_only).toBe(true)
  })

  it('becomes a read-only kit node marked masked', () => {
    const node = toFieldNode(revenue, { doc: {} })
    expect(node).toMatchObject({ readOnly: true, masked: true })
  })

  it("marks a grid's masked columns from its child meta", () => {
    const meta = {
      fields: [
        { fieldname: 'rate', fieldtype: 'Currency' },
        { fieldname: 'qty', fieldtype: 'Int' },
      ],
      masked_fields: ['rate'],
    }
    const [rate, qty] = withMaskedFields(meta)
    expect(rate).toMatchObject({ masked: 1, read_only: 1 })
    expect(qty.masked).toBeUndefined()
    expect(withMaskedFields({ fields: meta.fields })).toBe(meta.fields)
  })
})
