// CRM's side panel on the field kit: a page script's field properties and events
// on the panel, and every fieldtype's row, through useDocument and SidePanelLayout.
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
  rows: [{ name: 'r1', idx: 1, item: 'A' }],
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
  // the Details tab's layout holds every field
  createResource: (options) =>
    reactive({
      fetch() {},
      reload() {},
      update() {},
      submit() {},
      data: resourceData(options),
    }),
  createDocumentResource: (options) =>
    reactive({
      doc: {
        ...structuredClone(RECORD),
        doctype: options.doctype,
        name: options.name,
      },
      save: { submit: saved },
      reload: vi.fn(),
      isDirty: false,
    }),
  call: (...args) => call(...args),
}))
// the Details tab's layout holds Rows and Code; a grouped contact search answers
// its organization's contacts (the uncached search) and everyone else
function resourceData(options) {
  if (options.cache?.[0] === 'DataFields')
    return [{ sections: [{ columns: [{ fields: ['rows', 'code'] }] }] }]
  if (options.url !== 'frappe.desk.search.search_link') return null
  return options.cache
    ? [{ label: 'Bob Ray', value: 'bob' }]
    : [{ label: 'Ann Lee', value: 'ann' }]
}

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
    isManager: () => true,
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
])
const doctypesMeta = vi.hoisted(() => {
  const metas = {
    'GR Record': { fields: FIELDS },
    'GR Row': {
      fields: [{ fieldname: 'item', fieldtype: 'Data', in_list_view: 1 }],
    },
  }
  return new Proxy(metas, {
    get: (all, name) =>
      all[String(name).startsWith('GR Record') ? 'GR Record' : name],
  })
})
vi.mock('@/stores/meta', () => ({
  getMeta: () => ({
    doctypesMeta,
    doctypeMeta: { value: doctypesMeta['GR Record'] },
  }),
}))

const { Button } = await import('frappe-ui')
const { useDocument } = await import('@/data/document')
const SidePanelLayout = (await import('@/components/SidePanelLayout.vue'))
  .default

// happy-dom has no CSS.escape, which focusing a field in Details uses
globalThis.CSS ??= { escape: (text) => text }

let opened = 0
let app
let host

// opens a record of a new 'GR Record <n>' doctype with a page script and draws its side panel
async function openPanel(
  source,
  fields = FIELDS,
  props = {},
  doctype = `GR Record ${++opened}`,
) {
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
  const sections = [
    { name: 'details', label: 'Details', columns: [{ name: 'c', fields }] },
  ]
  app = createApp({
    render: () =>
      h(SidePanelLayout, {
        sections,
        doctype,
        docname: 'GR-1',
        detailsTab: 'details',
        ...props,
      }),
  })
  // as main.js registers them for the whole app
  app.config.globalProperties.__ = globalThis.__
  app.component('Button', Button)
  app.mount(host)
  await settle()
  return record
}

async function settle() {
  for (let i = 0; i < 4; i++) await nextTick()
  await new Promise((resolve) => setTimeout(resolve))
}

const row = (fieldname) =>
  host.querySelector(`.side-panel-row:has([data-fieldname="${fieldname}"])`)
const rest = (fieldname) =>
  host.querySelector(`[data-fieldname="${fieldname}"]`)

async function edit(fieldname, value) {
  rest(fieldname).dispatchEvent(new MouseEvent('click', { bubbles: true }))
  await settle()
  const input = row(fieldname).querySelector('input, textarea')
  input.value = value
  input.dispatchEvent(new Event('input', { bubbles: true }))
  input.dispatchEvent(new Event('change', { bubbles: true }))
  await settle()
}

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

describe('page script field properties on the side panel', () => {
  const SCRIPT = `export default { fields: {
    status: { label: 'Stage', description: 'Where the deal stands', reqd: true, options: [{ label: 'Open deal', value: 'Open' }, 'Won'] },
    next_step: { placeholder: 'What comes next?', onChange(page, value, old) { page.doc.probability = 50; page.fields.setError('next_step', 'Checked ' + value + ' after ' + old) } },
    website: { hidden: true },
    close_date: { placeholder: 'When it closes' },
    territory: { read_only: true },
    industry: { filters: { region: 'Asia' } },
    probability: { fieldtype: 'Percent' },
    recalculate: { onClick(page) { page.doc.status = 'Won' } },
    rows: { onRowAdd() {}, onRowRemove() {} },
  } }`

  it('sets label, description, reqd, options, placeholder, hidden, read_only and fieldtype', async () => {
    await openPanel(SCRIPT)
    const status = row('status')
    expect(status.textContent).toContain('Stage')
    expect(status.querySelector('[aria-label="Required"]')).toBeTruthy()
    expect(status.textContent).toContain('Where the deal stands')
    expect(rest('status').textContent).toContain('Open deal')
    expect(rest('status').closest('.sections').textContent).not.toContain(
      'Website',
    )
    expect(rest('website')).toBeNull()
    expect(rest('close_date').textContent).toContain('When it closes')
    expect(rest('territory').getAttribute('tabindex')).toBeNull()
    expect(rest('probability').textContent).toContain('%')
  })

  it('offers the options a script set', async () => {
    await openPanel(SCRIPT)
    rest('status').dispatchEvent(new MouseEvent('click', { bubbles: true }))
    await settle()
    const options = [...document.querySelectorAll('[role="option"]')].map((o) =>
      o.textContent.trim(),
    )
    expect(options).toEqual(expect.arrayContaining(['Open deal', 'Won']))
  })

  it('searches a Link with the filters a script set', async () => {
    await openPanel(SCRIPT)
    rest('industry').dispatchEvent(new MouseEvent('click', { bubbles: true }))
    await settle()
    expect(call).toHaveBeenCalledWith(
      'frappe.desk.search.search_link',
      expect.objectContaining({
        doctype: 'CRM Industry',
        filters: { region: 'Asia' },
      }),
    )
  })

  it("runs onChange with the value and the old value, shows setError's message and saves at once", async () => {
    const record = await openPanel(SCRIPT)
    await edit('next_step', 'Call back')
    expect(record.document.doc.next_step).toBe('Call back')
    expect(record.document.doc.probability).toBe(50)
    expect(row('next_step').textContent).toContain(
      'Checked Call back after Email them',
    )
    expect(
      row('next_step').querySelector('.field-box[data-error]'),
    ).toBeTruthy()
    expect(saved).toHaveBeenCalled()
  })

  it('saves nothing when an edit changes nothing', async () => {
    await openPanel(SCRIPT)
    await edit('next_step', 'Email them')
    expect(saved).not.toHaveBeenCalled()
  })

  it('hands a change to the page when it saves itself, as Lead and Deal do', async () => {
    const changes = []
    await openPanel(SCRIPT, FIELDS, {
      onBeforeFieldChange: (change) => changes.push(change),
    })
    await edit('next_step', 'Call back')
    expect(changes).toEqual([{ next_step: 'Call back' }])
    expect(saved).not.toHaveBeenCalled()
  })

  it("runs a Button's onClick", async () => {
    const record = await openPanel(SCRIPT)
    const button = [...host.querySelectorAll('button')].find((b) =>
      b.textContent.includes('Recalculate'),
    )
    button.click()
    await settle()
    expect(record.document.doc.status).toBe('Won')
  })

  it('opens a Table in Details, where its onRowAdd and onRowRemove run', async () => {
    await openPanel(SCRIPT)
    expect(rest('rows').textContent).toContain('1 item')
    rest('rows').dispatchEvent(new MouseEvent('click', { bubbles: true }))
    await settle()
    expect(router.replace).toHaveBeenCalledWith(
      expect.objectContaining({ hash: '#details' }),
    )
  })
})

describe('side panel sections that hide', () => {
  const field = (fieldname) => FIELDS.filter((f) => f.fieldname === fieldname)
  const sections = [
    { name: 'deal', label: 'Deal', columns: [{ fields: field('status') }] },
    {
      name: 'won',
      label: 'Won details',
      depends_on: 'eval:doc.status == "Won"',
      columns: [{ fields: field('next_step') }],
    },
    {
      name: 'never',
      label: 'Never shown',
      hidden: true,
      columns: [{ fields: field('website') }],
    },
  ]

  it("hides a hidden section, and one whose condition is false until its field's value makes it true", async () => {
    const record = await openPanel(null, FIELDS, { sections })
    expect(rest('status')).toBeTruthy()
    expect(rest('next_step')).toBeNull()
    expect(rest('website')).toBeNull()

    record.document.doc.status = 'Won'
    await settle()
    expect(rest('next_step')).toBeTruthy()
    expect(host.textContent).toContain('Won details')
    expect(rest('website')).toBeNull()
  })

  it("lets a script's hidden win over the condition", async () => {
    await openPanel(
      'export default { fields: { won: { hidden: false } } }',
      FIELDS,
      {
        sections,
      },
    )
    expect(rest('next_step')).toBeTruthy()
  })
})

describe('every fieldtype on the side panel', () => {
  const field = (fieldtype, extra = {}) => ({
    fieldname: fieldtype.toLowerCase().replace(/ /g, '_'),
    fieldtype,
    label: fieldtype,
    ...extra,
  })
  const ALL = [
    field('Data'),
    field('Small Text'),
    field('Int'),
    field('Float'),
    field('Currency'),
    field('Percent'),
    field('Check'),
    field('Select', { options: 'Open\nWon' }),
    field('Link', { options: 'CRM Territory' }),
    field('Dynamic Link', { options: 'link_doctype' }),
    field('Date'),
    field('Datetime'),
    field('Time'),
    field('Duration'),
    field('Rating'),
    field('Color'),
    field('Password'),
    field('Phone'),
    field('Read Only'),
    field('Autocomplete', { options: 'Red\nBlue' }),
    field('Attach'),
    field('Attach Image'),
    field('Geolocation'),
    field('Text Editor'),
    field('Markdown Editor'),
    field('Code'),
    field('JSON'),
    field('HTML Editor'),
    field('Table MultiSelect', { options: 'GR Row' }),
    field('Table', { fieldname: 'rows', options: 'GR Row' }),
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
  const VALUES = {
    data: 'Text',
    int: 3,
    currency: 12.5,
    check: 1,
    rating: 0.6,
    read_only: 'Fetched',
    phone: '+91 98200 11111',
    code: 'print(1)',
  }

  async function openAll() {
    const record = await openPanel(null, ALL)
    Object.assign(record.document.doc, VALUES)
    await settle()
    return record
  }

  it('draws a row for every value fieldtype, with its label', async () => {
    await openAll()
    for (const { fieldname, fieldtype, label } of ALL) {
      if (['HTML', 'Button'].includes(fieldtype)) continue
      expect(rest(fieldname), fieldtype).toBeTruthy()
      expect(row(fieldname).textContent, fieldtype).toContain(label)
    }
  })

  it('formats values at rest', async () => {
    await openAll()
    expect(rest('data').textContent).toContain('Text')
    expect(rest('currency').textContent).toContain('$')
    expect(rest('rating').querySelectorAll('svg').length).toBeGreaterThan(0)
    // a User rests on the user's avatar, with the availability dot, and full name
    expect(rest('owner_user').textContent).toContain('Jane Sales')
    expect(rest('owner_user').querySelector('.bg-green-500')).toBeTruthy()
    expect(rest('owner_user').querySelector('input')).toBeNull()
  })

  it("opens the User picker from the row's rest view", async () => {
    await openAll()
    rest('owner_user').dispatchEvent(new MouseEvent('click', { bubbles: true }))
    await settle()
    const input = row('owner_user').querySelector('[data-slot="input"], input')
    expect(input.value).toBe('Jane Sales')
    expect(input.getAttribute('aria-expanded')).toBe('true')
  })

  it('keeps Read Only read-only, and edits Autocomplete in its picker', async () => {
    await openAll()
    expect(rest('read_only').getAttribute('tabindex')).toBeNull()
    rest('read_only').dispatchEvent(new MouseEvent('click', { bubbles: true }))
    await settle()
    expect(row('read_only').querySelector('input')).toBeNull()
    rest('autocomplete').dispatchEvent(
      new MouseEvent('click', { bubbles: true }),
    )
    await settle()
    expect(row('autocomplete').querySelector('[role="combobox"]')).toBeTruthy()
  })

  it('opens heavy fields in Details and edits the rest in place', async () => {
    await openAll()
    const arrow = (fieldname) =>
      row(fieldname).querySelector('.lucide-arrow-up-right')
    expect(arrow('code')).toBeTruthy()
    expect(arrow('rows')).toBeTruthy()
    // JSON is not in this Details layout, so its row edits it
    expect(arrow('json')).toBeNull()
  })

  it("draws HTML's template, the Button, and Phone's call action", async () => {
    await openAll()
    expect(host.textContent).toContain('Hello Acme')
    const buttons = [...host.querySelectorAll('button')].map((b) =>
      b.textContent.trim(),
    )
    expect(buttons).toContain('Recalculate')
    expect(
      row('phone').querySelector('[aria-label="Call"], [title="Call"]'),
    ).toBeTruthy()
  })

  it("shows a script's HTML as it is, not as a template", async () => {
    const record = await openAll()
    record.document.fieldHtmlMap.note_html = '<p>Literal {{ note }}</p>'
    await settle()
    expect(host.textContent).toContain('Literal {{ note }}')
  })

  it("rests a script's Dropdown on its primary value and opens its list on a click", async () => {
    const record = await openAll()
    record.document.fieldPropertyOverrides.data = {
      fieldtype: 'Dropdown',
      options: [
        { name: 'a', value: 'a@x.com', selected: true },
        { name: 'b', value: 'b@x.com', selected: false },
      ],
    }
    record.document.doc.data = 'a@x.com'
    await settle()
    expect(rest('data').textContent).toContain('a@x.com')
    expect(rest('data').querySelector('.lucide-chevron-down')).toBeTruthy()
    expect(rest('data').querySelector('.dropdown-button')).toBeNull()
    rest('data').dispatchEvent(new MouseEvent('click', { bubbles: true }))
    await settle()
    expect(row('data').querySelector('.dropdown-button').textContent).toContain(
      'a@x.com',
    )
    // the list opens with the click, not on a second one
    expect(document.body.textContent).toContain('b@x.com')
    expect(document.body.textContent).toContain('Create New')
  })

  it('sets no value from a Dropdown, in a panel row or a form: its items save themselves', async () => {
    const DropdownField = (await import('@/fieldKit/DropdownField.vue')).default
    const changes = []
    const value = reactive({ email: 'a@x.com' })
    host = document.createElement('div')
    document.body.appendChild(host)
    app = createApp({
      render: () =>
        [true, false].map((panel) =>
          h(DropdownField, {
            field: { fieldname: 'email', label: 'Email' },
            modelValue: value.email,
            panel,
            onChange: (next) => changes.push(next),
          }),
        ),
    })
    app.config.globalProperties.__ = globalThis.__
    app.component('Button', Button)
    app.mount(host)
    value.email = 'b@x.com'
    await settle()
    expect(changes).toEqual([])
  })

  it("keeps a Dropdown row's new primary on Esc, and saves nothing more", async () => {
    const record = await openAll()
    record.document.fieldPropertyOverrides.data = {
      fieldtype: 'Dropdown',
      options: [{ name: 'a', value: 'a@x.com', selected: true }],
    }
    record.document.doc.data = 'a@x.com'
    await settle()
    rest('data').dispatchEvent(new MouseEvent('click', { bubbles: true }))
    await settle()
    // an item saved itself as primary and the record reloaded
    record.document.doc.data = 'b@x.com'
    await settle()
    row('data')
      .querySelector('.field')
      .dispatchEvent(
        new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }),
      )
    await settle()
    // the kit's row keeps a value the record changed while it was open
    expect(row('data').querySelector('.dropdown-button')).toBeNull()
    expect(rest('data').textContent).toContain('b@x.com')
    expect(record.document.doc.data).toBe('b@x.com')
    expect(saved).not.toHaveBeenCalled()
  })
})

describe("Deal's contact on the side panel", () => {
  const contact = {
    fieldname: 'contact',
    fieldtype: 'Link',
    options: 'Contact',
    label: 'Contact',
  }

  // the organization's contacts, else everyone
  function searchContacts(method, params) {
    if (method !== 'frappe.desk.search.search_link') return null
    const ann = { value: 'ann', label: 'Ann Lee' }
    return params.filters?.company_name
      ? [ann]
      : [ann, { value: 'bob', label: 'Bob Ray' }]
  }

  async function openContact(organization) {
    call.mockImplementation(async (...args) => searchContacts(...args))
    const record = await openPanel(null, [contact], {}, 'CRM Deal')
    record.document.doc.organization = organization
    await settle()
    rest('contact').dispatchEvent(new MouseEvent('click', { bubbles: true }))
    await settle()
    return document.body.textContent
  }

  it("lists the organization's contacts first, through the kit's Link sections", async () => {
    const list = await openContact('Acme')
    expect(call).toHaveBeenCalledWith(
      'frappe.desk.search.search_link',
      expect.objectContaining({ filters: { company_name: 'Acme' } }),
    )
    expect(list).toContain('Contacts at Acme')
    expect(list).toContain('Other contacts')
    // Ann is at Acme, so she shows in the first section only
    expect(list.indexOf('Ann Lee')).toBeLessThan(list.indexOf('Other contacts'))
    expect(list.indexOf('Other contacts')).toBeLessThan(list.indexOf('Bob Ray'))
    expect(list.match(/Ann Lee/g)).toHaveLength(1)
  })

  it('lists every contact in one list when the deal has no organization', async () => {
    const list = await openContact('')
    expect(list).toContain('Bob Ray')
    expect(list).not.toContain('Contacts at')
    expect(list).not.toContain('Other contacts')
  })
})

describe('panel rows on a phone', () => {
  const SCRIPT = `export default { fields: {
    status: { label: 'Stage', reqd: true, options: [{ label: 'Open deal', value: 'Open' }, 'Won'] },
    website: { hidden: true },
    territory: { read_only: true },
    industry: { filters: { region: 'Asia' } },
    probability: { fieldtype: 'Percent' },
  } }`

  beforeEach(() => window.happyDOM.setViewport({ width: 390, height: 844 }))
  afterEach(() => window.happyDOM.setViewport({ width: 1024, height: 768 }))

  it('sets label, reqd, options, hidden, read_only and fieldtype at 390px', async () => {
    await openPanel(SCRIPT)
    expect(row('status').textContent).toContain('Stage')
    expect(row('status').querySelector('[aria-label="Required"]')).toBeTruthy()
    expect(rest('status').textContent).toContain('Open deal')
    expect(rest('website')).toBeNull()
    expect(rest('territory').getAttribute('tabindex')).toBeNull()
    expect(rest('probability').textContent).toContain('%')
  })

  it("opens a Select in the kit's sheet with the script's options", async () => {
    await openPanel(SCRIPT)
    rest('status').dispatchEvent(new MouseEvent('click', { bubbles: true }))
    await settle()
    const sheet = document.querySelector('[role="dialog"]')
    expect(sheet.textContent).toContain('Stage')
    expect(sheet.textContent).toContain('Open deal')
    expect(sheet.textContent).toContain('Won')
  })

  it("keeps the kit's Link, searched with the script's filters", async () => {
    await openPanel(SCRIPT)
    rest('industry').dispatchEvent(new MouseEvent('click', { bubbles: true }))
    await settle()
    // CRM's phone sheets are for forms only (fieldKit/phone)
    expect(row('industry').querySelector('[aria-haspopup="dialog"]')).toBeNull()
    expect(call).toHaveBeenCalledWith(
      'frappe.desk.search.search_link',
      expect.objectContaining({
        doctype: 'CRM Industry',
        filters: { region: 'Asia' },
      }),
    )
  })
})
