// CRM's Details tab and grid row dialog on the field kit: a page script's field, tab and
// section properties and events, and every fieldtype, through useDocument and FieldLayout.
import { createApp, h, nextTick, reactive } from 'vue'

const call = vi.hoisted(() => vi.fn(async () => null))
const saved = vi.hoisted(() => vi.fn(async () => 'saved'))
const listResources = vi.hoisted(() => ({}))
const router = vi.hoisted(() => ({
  push: vi.fn(),
  replace: vi.fn(async () => {}),
  resolve: (route) => ({ href: route.path ?? `/${route.name}` }),
  currentRoute: { value: { name: 'Deal', params: {}, hash: '' } },
  beforeEach() {},
  afterEach() {},
  onError() {},
}))
const RECORD = vi.hoisted(() => ({
  status: 'Open',
  next_step: 'Email them',
  territory: 'India',
  probability: 10,
  owner_user: 'jane@a.com',
  check: 1,
  rating: 0.6,
  code: 'print(1)',
  rows: [
    {
      name: 'r1',
      idx: 1,
      item: 'A',
      qty: 1,
      parentfield: 'rows',
      doctype: 'GR Row',
    },
    {
      name: 'r2',
      idx: 2,
      item: 'B',
      qty: 2,
      parentfield: 'rows',
      doctype: 'GR Row',
    },
  ],
  note: 'Acme',
}))

vi.mock('frappe-ui', async (original) => ({
  ...(await original()),
  createListResource: (options) => {
    const key = `${options.filters.dt}:${options.filters.view}`
    listResources[key] = options
    return reactive({
      data: undefined,
      loading: false,
      list: { promise: Promise.resolve() },
      fetch() {},
    })
  },
  createResource: (options) =>
    reactive({
      fetch() {},
      reload() {},
      update() {},
      submit() {},
      data: options.cache?.[0] === 'DataFields' ? TABS : null,
    }),
  createDocumentResource: (options) => {
    const doc = {
      ...structuredClone(RECORD),
      doctype: options.doctype,
      name: options.name,
    }
    return reactive({
      doc,
      originalDoc: structuredClone(doc),
      get: { loading: false },
      save: { submit: saved, loading: false },
      reload: vi.fn(),
      isDirty: false,
    })
  },
  call: (...args) => call(...args),
}))

vi.mock('@/router', () => ({ default: router }))
vi.mock('vue-router', async (original) => ({
  ...(await original()),
  useRouter: () => router,
  useRoute: () => router.currentRoute.value,
}))
vi.mock('@/stores/global', () => ({
  globalStore: () => ({ $dialog: vi.fn(), $socket: null, makeCall: vi.fn() }),
}))
vi.mock('@/stores/users', () => ({
  usersStore: () => ({
    users: { data: { crmUsers: [{ name: 'jane@a.com' }] } },
    getUser: (name) => ({
      name,
      full_name: 'Jane Sales',
      role: 'Sales Manager',
    }),
    isManager: () => false,
  }),
}))
vi.mock('@/stores/availability', () => ({
  availabilityStore: () => ({
    crmUserStatus: () => 'Available',
    dotColor: () => 'bg-green-500',
  }),
}))
vi.mock('@/utils/session', () => ({ getSessionUser: () => 'jane@a.com' }))
vi.mock('@/composables/useAttachments', () => ({
  useAttachments: () => ({ trackOldFile() {}, processPendingDeletions() {} }),
}))
vi.mock('@/utils/dialogs', () => ({ createDialog: vi.fn() }))
const FIELDS = vi.hoisted(() => [
  {
    fieldname: 'status',
    fieldtype: 'Select',
    label: 'Status',
    options: 'Open\nLost',
  },
  { fieldname: 'next_step', fieldtype: 'Data', label: 'Next Step' },
  { fieldname: 'website', fieldtype: 'Data', label: 'Website' },
  { fieldname: 'territory', fieldtype: 'Data', label: 'Territory' },
  {
    fieldname: 'industry',
    fieldtype: 'Link',
    label: 'Industry',
    options: 'CRM Industry',
  },
  { fieldname: 'probability', fieldtype: 'Int', label: 'Probability' },
  { fieldname: 'close_date', fieldtype: 'Date', label: 'Close Date' },
  { fieldname: 'recalculate', fieldtype: 'Button', label: 'Recalculate' },
  { fieldname: 'rows', fieldtype: 'Table', label: 'Rows', options: 'GR Row' },
  { fieldname: 'later', fieldtype: 'Data', label: 'Later' },
])
const ROW_FIELDS = vi.hoisted(() => [
  { fieldname: 'item', fieldtype: 'Data', label: 'Item', in_list_view: 1 },
  { fieldname: 'qty', fieldtype: 'Int', label: 'Qty', in_list_view: 1 },
  { fieldname: 'code', fieldtype: 'Code', label: 'Code' },
])
// a Main tab of two sections, and a More tab
const TABS = vi.hoisted(() => [
  {
    name: 'main_tab',
    label: 'Main',
    sections: [
      {
        name: 'basics',
        label: 'Basics',
        columns: [{ name: 'c1', fields: FIELDS.slice(0, 8) }],
      },
      {
        name: 'tables',
        label: 'Tables',
        columns: [{ name: 'c2', fields: [FIELDS[8]] }],
      },
    ],
  },
  {
    name: 'more_tab',
    label: 'More',
    sections: [
      {
        name: 'later_section',
        label: 'Later',
        columns: [{ name: 'c3', fields: [FIELDS[9]] }],
      },
    ],
  },
])
const doctypesMeta = vi.hoisted(() => {
  const metas = {
    'GR Record': { fields: FIELDS },
    'GR Row': { fields: ROW_FIELDS },
  }
  return new Proxy(metas, {
    get: (all, name) =>
      all[
        String(name).startsWith('GR Record') || name === 'CRM Deal'
          ? 'GR Record'
          : name
      ],
  })
})
vi.mock('@/stores/meta', () => ({
  getMeta: () => ({
    doctypesMeta,
    doctypeMeta: { value: doctypesMeta['GR Record'] },
    getGridViewSettings: () => ({}),
  }),
}))

const { Button } = await import('frappe-ui')
// the kit's Text Editor loads its editor on first draw; loaded here, no load outlives the file
await import('../../../../frappe/ui/src/components/Fields/TextEditorInput.vue')
const { useDocument } = await import('@/data/document')
const FieldLayout = (await import('@/components/FieldLayout/FieldLayout.vue'))
  .default
const DataFields = (await import('@/components/Activities/DataFields.vue'))
  .default

// happy-dom has no CSS.escape or scrollIntoView, which landing on a field uses
globalThis.CSS ??= { escape: (text) => text }
Element.prototype.scrollIntoView ??= () => {}

let opened = 0
let app
let host

// opens a record of a new 'GR Record <n>' doctype (or of `doctype`) with a page script, and mounts `render`
async function openRecord(source, render, doctype = `GR Record ${++opened}`) {
  const record = useDocument(doctype, 'GR-1')
  listResources[`${doctype}:Form`].onSuccess(
    source
      ? [
          {
            name: 's',
            dt: doctype,
            view: 'Form',
            script: source,
            is_standard: 0,
          },
        ]
      : [],
  )
  await record.setupFormScript()
  host = document.createElement('div')
  document.body.appendChild(host)
  app = createApp({ render: () => render(doctype) })
  // as main.js registers them for the whole app
  app.config.globalProperties.__ = globalThis.__
  app.component('Button', Button)
  app.mount(host)
  await settle()
  return record
}

const openDetails = (source, tabs = TABS) =>
  openRecord(source, (doctype) =>
    h(FieldLayout, { tabs, doctype, docname: 'GR-1', data: {} }),
  )

async function settle() {
  for (let i = 0; i < 4; i++) await nextTick()
  await new Promise((resolve) => setTimeout(resolve))
}

const field = (fieldname, root = host) =>
  root.querySelector(`.field[data-fieldname="${fieldname}"]`)

async function edit(fieldname, value, root = host) {
  const input = field(fieldname, root).querySelector('input, textarea')
  input.value = value
  input.dispatchEvent(new Event('input', { bubbles: true }))
  input.dispatchEvent(new Event('change', { bubbles: true }))
  await settle()
}

const tabLabels = () =>
  [...host.querySelectorAll('[role="tab"]')].map((tab) =>
    tab.textContent.trim(),
  )

beforeEach(() => {
  call.mockReset().mockResolvedValue([])
  saved.mockClear()
  vi.spyOn(console, 'warn').mockImplementation(() => {})
})
afterEach(() => {
  app?.unmount()
  host?.remove()
  vi.restoreAllMocks()
})

describe('page script properties on Details', () => {
  const SCRIPT = `export default { fields: {
    status: { label: 'Stage', description: 'Where the deal stands', reqd: (page) => true, options: [{ label: 'Open deal', value: 'Open' }, 'Won'] },
    next_step: { placeholder: 'What comes next?', onChange(page, value, old) { page.doc.probability = 50; page.fields.setError('next_step', 'Checked ' + value + ' after ' + old) } },
    website: { hidden: (page) => true },
    close_date: { placeholder: 'When it closes' },
    territory: { read_only: (page) => true },
    industry: { filters: { region: 'Asia' } },
    probability: { fieldtype: 'Percent' },
    recalculate: { onClick(page) { page.doc.status = 'Won'; page.fields.focus('later') } },
    rows: { onRowAdd(page, row) { page.doc.next_step = 'Row ' + row.idx } },
    tables: { hidden: (page) => page.doc.status === 'Lost' },
    more_tab: { label: 'More (script)' },
  } }`

  it('sets label, description, reqd, options, placeholder, hidden, read_only and fieldtype', async () => {
    await openDetails(SCRIPT)
    const status = field('status')
    expect(status.textContent).toContain('Stage')
    expect(status.textContent).toContain('Where the deal stands')
    expect(status.querySelector('[data-slot="label"]').textContent).toContain(
      '*',
    )
    expect(status.textContent).toContain('Open deal')
    expect(field('website')).toBeNull()
    expect(field('close_date').innerHTML).toContain('When it closes')
    expect(field('territory').querySelector('input')).toBeNull()
    expect(field('probability').querySelector('input').value).toContain('%')
  })

  it('searches a Link with the filters a script set', async () => {
    await openDetails(SCRIPT)
    field('industry').querySelector('button, input').click()
    await settle()
    expect(call).toHaveBeenCalledWith(
      'frappe.desk.search.search_link',
      expect.objectContaining({
        doctype: 'CRM Industry',
        filters: { region: 'Asia' },
      }),
    )
  })

  it("runs onChange with the value and the old value, shows setError's message and waits for Save", async () => {
    const record = await openDetails(SCRIPT)
    await edit('next_step', 'Call back')
    expect(record.document.doc.next_step).toBe('Call back')
    expect(record.document.doc.probability).toBe(50)
    expect(field('next_step').textContent).toContain(
      'Checked Call back after Email them',
    )
    expect(saved).not.toHaveBeenCalled()
  })

  it('runs nothing when an edit changes nothing', async () => {
    const record = await openDetails(SCRIPT)
    await edit('next_step', 'Email them')
    expect(record.document.doc.probability).toBe(10)
  })

  it("runs a Button's onClick, and fields.focus lands on a field in another tab", async () => {
    const record = await openDetails(SCRIPT)
    const button = [...host.querySelectorAll('button')].find((b) =>
      b.textContent.includes('Recalculate'),
    )
    button.click()
    await settle()
    await settle()
    expect(record.document.doc.status).toBe('Won')
    expect(
      host.querySelector('[role="tab"][aria-selected="true"]').textContent,
    ).toContain('More')
    expect(document.activeElement).toBe(field('later').querySelector('input'))
  })

  it('maps tab and section properties onto the tab strip and sections', async () => {
    const record = await openDetails(SCRIPT)
    expect(tabLabels()).toEqual(['Main', 'More (script)'])
    expect(host.textContent).toContain('Tables')
    record.document.doc.status = 'Lost'
    await settle()
    expect(field('rows')).toBeNull()
  })

  it("takes the old script API's tab hidden and section opened", async () => {
    const record = await openDetails(null)
    record.document.fieldPropertyOverrides.more_tab = { hidden: true }
    record.document.fieldPropertyOverrides.tables = {
      label: 'Lines',
      opened: false,
    }
    await settle()
    // one labelled tab keeps its strip, as before the kit
    expect(tabLabels()).toEqual(['Main'])
    expect(host.textContent).toContain('Lines')
    expect(
      field('rows').closest('.form-section-content').getAttribute('data-state'),
    ).toBe('closed')
  })

  it("draws a Table in the kit's grid, whose onRowAdd runs", async () => {
    const record = await openDetails(SCRIPT)
    expect(field('rows').querySelectorAll('.grid-row')).toHaveLength(2)
    ;[...field('rows').querySelectorAll('button')]
      .find((b) => b.textContent.includes('Add Row'))
      .click()
    await settle()
    expect(record.document.doc.next_step).toBe('Row 3')
  })
})

describe('the save model on Details', () => {
  it('marks the record dirty and saves only on Save', async () => {
    const record = await openRecord(null, (doctype) =>
      h(DataFields, { doctype, docname: 'GR-1' }),
    )
    await edit('next_step', 'Call back')
    expect(record.document.isDirty).toBe(true)
    expect(saved).not.toHaveBeenCalled()
    ;[...host.querySelectorAll('button')]
      .find((b) => b.textContent.trim() === 'Save')
      .click()
    await settle()
    expect(saved).toHaveBeenCalled()
  })
})

describe('every fieldtype', () => {
  const make = (fieldtype, extra = {}) => ({
    fieldname: fieldtype.toLowerCase().replace(/ /g, '_'),
    fieldtype,
    label: fieldtype,
    ...extra,
  })
  const ALL = [
    make('Data'),
    make('Small Text'),
    make('Text'),
    make('Long Text'),
    make('Int'),
    make('Float'),
    make('Currency'),
    make('Percent'),
    make('Check'),
    make('Select', { options: 'Open\nWon' }),
    make('Link', { options: 'CRM Territory' }),
    make('Dynamic Link', { options: 'link_doctype' }),
    make('Date'),
    make('Datetime'),
    make('Time'),
    make('Duration'),
    make('Rating'),
    make('Color'),
    make('Password'),
    make('Phone'),
    make('Read Only'),
    make('Autocomplete', { options: 'Red\nBlue' }),
    make('Attach'),
    make('Attach Image'),
    make('Geolocation'),
    make('Text Editor'),
    make('Markdown Editor'),
    make('Code'),
    make('JSON'),
    make('HTML Editor'),
    make('Heading'),
    make('Table MultiSelect', { options: 'GR Row' }),
    {
      fieldname: 'owner_user',
      fieldtype: 'Link',
      options: 'User',
      label: 'Owner',
    },
    {
      fieldname: 'note_html',
      fieldtype: 'HTML',
      options: '<p>Hello {{ note }}</p>',
    },
    { fieldname: 'recalculate', fieldtype: 'Button', label: 'Recalculate' },
  ]
  // the registry's fieldtype each draws through; CRM's own where the kit has none
  const DRAWN_AS = {
    'Read Only': 'Read Only',
    Link: 'Link',
    owner_user: 'User',
  }
  const VALUES = {
    data: 'Text',
    currency: 12.5,
    read_only: 'Fetched',
    phone: '+91 98200 11111',
    code: 'print(1)',
  }
  const tabsOf = (fields) => [
    { name: 't', sections: [{ name: 's', columns: [{ name: 'c', fields }] }] },
  ]

  it('draws each fieldtype through the kit on Details, with its label', async () => {
    const record = await openDetails(null, tabsOf(ALL))
    Object.assign(record.document.doc, VALUES)
    await settle()
    for (const { fieldname, fieldtype, label } of ALL) {
      const cell = field(fieldname)
      expect(cell, fieldtype).toBeTruthy()
      expect(cell.dataset.fieldtype, fieldtype).toBe(
        DRAWN_AS[fieldname] ?? DRAWN_AS[fieldtype] ?? fieldtype,
      )
      // the map and the code editors load lazily
      if (
        ![
          'HTML',
          'Geolocation',
          'Markdown Editor',
          'Code',
          'JSON',
          'HTML Editor',
        ].includes(fieldtype)
      )
        expect(cell.textContent, fieldtype).toContain(label)
    }
    expect(field('data').querySelector('input').value).toBe('Text')
    expect(field('currency').querySelector('input').value).toContain('$')
    expect(field('read_only').querySelector('input')).toBeNull()
    expect(field('read_only').textContent).toContain('Fetched')
    expect(field('note_html').textContent).toContain('Hello Acme')
    expect(
      field('phone').querySelector('[aria-label="Call"], [title="Call"]'),
    ).toBeTruthy()
    expect(field('owner_user').querySelector('input').value).toBe('Jane Sales')
  })

  it("shows a script's HTML as it is, and draws a script's Dropdown with its label", async () => {
    const record = await openDetails(null, tabsOf(ALL))
    record.document.fieldHtmlMap.note_html = '<p>Literal {{ note }}</p>'
    record.document.fieldPropertyOverrides.data = {
      fieldtype: 'Dropdown',
      options: [{ name: 'a', value: 'a@x.com', selected: true }],
    }
    record.document.doc.data = 'a@x.com'
    await settle()
    expect(field('note_html').textContent).toContain('Literal {{ note }}')
    expect(field('data').textContent).toContain('Data')
    expect(
      field('data').querySelector('.dropdown-button').textContent,
    ).toContain('a@x.com')
  })
})

describe('Links in dialogs', () => {
  it("does not open a Link's record from a dialog, only from a saved record", async () => {
    const org = {
      fieldname: 'organization',
      fieldtype: 'Link',
      label: 'Organization',
      options: 'CRM Organization',
    }
    const tabs = [
      {
        name: 't',
        sections: [{ name: 's', columns: [{ name: 'c', fields: [org] }] }],
      },
    ]
    const opens = () =>
      field('organization').querySelector('[data-slot="redirect"], a[href]')

    const saved = await openDetails(null, tabs)
    saved.document.doc.organization = 'Acme'
    await settle()
    expect(opens()).toBeTruthy()
    app.unmount()
    host.remove()

    await openRecord(null, () =>
      h(FieldLayout, {
        tabs,
        data: reactive({ organization: 'Acme' }),
        doctype: 'GR Row',
        context: { fieldPropertyOverrides: {} },
      }),
    )
    expect(opens()).toBeNull()
  })
})

describe("Deal's contact on Details", () => {
  const contact = {
    fieldname: 'contact',
    fieldtype: 'Link',
    label: 'Contact',
    options: 'Contact',
  }
  const tabs = [
    {
      name: 't',
      sections: [{ name: 's', columns: [{ name: 'c', fields: [contact] }] }],
    },
  ]

  // the Link searches as it takes focus: one search per section
  async function contactSearches(organization) {
    const record = await openRecord(
      null,
      (doctype) => h(FieldLayout, { tabs, doctype, docname: 'GR-1', data: {} }),
      'CRM Deal',
    )
    record.document.doc.organization = organization
    await settle()
    call.mockClear()
    field('contact').querySelector('input').focus()
    await settle()
    return call.mock.calls
      .filter(([method]) => method === 'frappe.desk.search.search_link')
      .map(([, params]) => params.filters ?? {})
  }

  it("searches the organization's contacts first, then the rest", async () => {
    const searches = await contactSearches('Acme')
    expect(searches).toContainEqual({ company_name: 'Acme' })
    expect(searches.some((filters) => !filters.company_name)).toBe(true)
  })

  it('searches every contact in one list without an organization', async () => {
    const searches = await contactSearches('')
    expect(searches.length).toBeGreaterThan(0)
    expect(searches.every((filters) => !filters.company_name)).toBe(true)
  })
})

describe('a dialog of its own values', () => {
  it("sets a value on commit and applies the dialog's script properties", async () => {
    const values = reactive({ next_step: '' })
    const context = reactive({
      fieldPropertyOverrides: { website: { hidden: true } },
    })
    await openRecord(null, () =>
      h(FieldLayout, {
        tabs: [
          {
            name: 't',
            sections: [
              {
                name: 's',
                columns: [{ name: 'c', fields: FIELDS.slice(1, 3) }],
              },
            ],
          },
        ],
        data: values,
        doctype: '',
        context,
      }),
    )
    expect(field('website')).toBeNull()
    await edit('next_step', 'Call back')
    expect(values.next_step).toBe('Call back')
  })
})
