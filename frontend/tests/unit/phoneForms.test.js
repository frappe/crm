// CRM's forms below 640px on the field kit: CRM's phone pickers behind the kit's registry
// (fieldKit/phone), a page script's properties in the phone Details sheet and the kit's row
// sheet, and the required fields a failed save marks.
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
  industry: 'Retail',
  close_date: '2026-12-24',
  rows: [
    {
      name: 'r1',
      idx: 1,
      item: 'A',
      qty: 1,
      parentfield: 'rows',
      doctype: 'GR Row',
    },
  ],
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
      data: LAYOUTS[options.cache?.[0]] ?? null,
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
  // CRM's sheets search by GET, with filters as JSON
  frappeRequest: ({ url, params }) =>
    call(url, {
      ...params,
      filters: params.filters && JSON.parse(params.filters),
    }),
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
    getUser: (name) => ({ name, full_name: 'Jane Sales' }),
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
  { fieldname: 'close_date', fieldtype: 'Date', label: 'Close Date' },
  { fieldname: 'call_at', fieldtype: 'Datetime', label: 'Call At' },
  {
    fieldname: 'color',
    fieldtype: 'Autocomplete',
    label: 'Color',
    options: 'Red\nBlue',
  },
  {
    fieldname: 'link_doctype',
    fieldtype: 'Link',
    label: 'Link Type',
    options: 'DocType',
  },
  {
    fieldname: 'linked',
    fieldtype: 'Dynamic Link',
    label: 'Linked',
    options: 'link_doctype',
  },
  {
    fieldname: 'tags',
    fieldtype: 'Table MultiSelect',
    label: 'Tags',
    options: 'GR Tag',
  },
  { fieldname: 'rows', fieldtype: 'Table', label: 'Rows', options: 'GR Row' },
])
const ROW_FIELDS = vi.hoisted(() => [
  { fieldname: 'item', fieldtype: 'Data', label: 'Item', in_list_view: 1 },
  { fieldname: 'qty', fieldtype: 'Int', label: 'Qty', in_list_view: 1 },
  {
    fieldname: 'region',
    fieldtype: 'Link',
    label: 'Region',
    options: 'CRM Territory',
    in_list_view: 1,
  },
])
// the Data Fields layout: a section whose second column holds only side panel fields
const TABS = vi.hoisted(() => [
  {
    name: 'main_tab',
    label: 'Main',
    sections: [
      {
        name: 'basics',
        label: 'Basics',
        columns: [
          {
            name: 'left',
            fields: FIELDS.filter((f) => f.fieldtype !== 'Table'),
          },
          { name: 'right', fields: [{ fieldname: 'territory' }] },
        ],
      },
      {
        name: 'tables',
        label: 'Tables',
        columns: [{ name: 'c2', fields: [FIELDS.at(-1)] }],
      },
    ],
  },
])
// the Data Fields layout, and the Grid Row layout the row sheet draws
const LAYOUTS = vi.hoisted(() => ({
  DataFields: TABS,
  // an action form's fields: one required, one required with a default the server fills
  'Quick Entry': [
    {
      name: 'qe',
      sections: [
        {
          name: 'qe_section',
          columns: [
            {
              name: 'qe_column',
              fields: [
                {
                  fieldname: 'title',
                  fieldtype: 'Data',
                  label: 'Title',
                  reqd: 1,
                },
                {
                  fieldname: 'stage',
                  fieldtype: 'Data',
                  label: 'Stage',
                  reqd: 1,
                  default: 'New',
                },
                {
                  fieldname: 'code',
                  fieldtype: 'Data',
                  label: 'Code',
                  reqd: 1,
                  read_only: 1,
                },
                {
                  fieldname: 'reason',
                  fieldtype: 'Data',
                  label: 'Reason',
                  reqd: 1,
                  depends_on: 'eval:doc.title == "Lost"',
                },
              ],
            },
          ],
        },
      ],
    },
  ],
  'Grid Row': [
    {
      name: 'row_tab',
      sections: [{ name: 'row', columns: [{ name: 'c', fields: ROW_FIELDS }] }],
    },
  ],
}))
const doctypesMeta = vi.hoisted(() => {
  const metas = {
    'GR Record': { fields: FIELDS },
    'GR Row': { fields: ROW_FIELDS },
    'GR Tag': {
      fields: [
        {
          fieldname: 'tag',
          fieldtype: 'Link',
          label: 'Tag',
          options: 'CRM Tag',
        },
      ],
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
    getGridViewSettings: () => ({}),
  }),
}))

const { Button } = await import('frappe-ui')
const fields = await import('@framework/ui/fields')
// the kit's Text Editor loads its editor on first draw; loaded here, no load outlives the file
await import('../../../../frappe/ui/src/components/Fields/TextEditorInput.vue')
const { useDocument } = await import('@/data/document')
const { usesPhoneSheet } = await import('@/fieldKit/phone')
// the shim loads its controls on their first draw; loaded here, they draw at once
await Promise.all([
  import('@/fieldKit/phone/PhoneDateField.vue'),
  import('@/fieldKit/phone/PhoneLinkField.vue'),
  import('@/fieldKit/phone/PhoneSelectField.vue'),
  import('@/fieldKit/phone/PhoneTableMultiSelectField.vue'),
])
const FieldLayout = (await import('@/components/FieldLayout/FieldLayout.vue'))
  .default
const DetailsSheetPhone = (
  await import('@/components/GenericRecord/phone/DetailsSheetPhone.vue')
).default

// happy-dom has no CSS.escape or scrollIntoView, which landing on a field uses
globalThis.CSS ??= { escape: (text) => text }
Element.prototype.scrollIntoView ??= () => {}

const PICKERS = [
  'status',
  'industry',
  'close_date',
  'call_at',
  'color',
  'linked',
  'tags',
]

let opened = 0
let app
let host

async function openRecord(source, render) {
  const doctype = `GR Record ${++opened}`
  const record = useDocument(doctype, 'GR-1')
  listResources[`${doctype}:Form`].onSuccess(
    source ? [{ name: 's', dt: doctype, view: 'Form', script: source }] : [],
  )
  await record.setupFormScript()
  host = document.createElement('div')
  document.body.appendChild(host)
  app = createApp({ render: () => render(doctype) })
  app.config.globalProperties.__ = globalThis.__
  app.component('Button', Button)
  app.mount(host)
  await settle()
  return record
}

const openForm = (source) =>
  openRecord(source, (doctype) =>
    h(FieldLayout, { tabs: TABS, doctype, docname: 'GR-1', data: {} }),
  )

// the phone record page's Details sheet, opened
async function openSheet(source, panelSections = []) {
  const state = reactive({ open: false })
  const record = await openRecord(source, (doctype) =>
    h(DetailsSheetPhone, {
      doctype,
      name: 'GR-1',
      panelSections,
      getScriptProps: () => ({}),
      open: state.open,
      'onUpdate:open': (open) => (state.open = open),
    }),
  )
  state.open = true
  await settle()
  return record
}

async function settle() {
  for (let i = 0; i < 4; i++) await nextTick()
  await new Promise((resolve) => setTimeout(resolve))
}

function setWidth(width) {
  window.happyDOM.setViewport({ width, height: 844 })
  return settle()
}

const field = (fieldname, root = document.body) =>
  root.querySelector(`.field[data-fieldname="${fieldname}"]`)
// CRM's phone picker box (see PhonePickerBox)
const phoneBox = (fieldname) =>
  field(fieldname)?.querySelector('button[aria-haspopup="dialog"]')
const sheetButton = (text) =>
  [...document.querySelectorAll('[role="dialog"] button')].find(
    (button) => button.textContent.trim() === text,
  )

beforeEach(async () => {
  call.mockReset().mockResolvedValue([])
  saved.mockClear()
  vi.spyOn(console, 'warn').mockImplementation(() => {})
  await setWidth(390)
})
afterEach(async () => {
  app?.unmount()
  host?.remove()
  vi.restoreAllMocks()
  await setWidth(1024)
})

describe('the phone picker shim', () => {
  it("draws CRM's sheet pickers below 640px and the kit's controls above", async () => {
    await openForm(null)
    for (const fieldname of PICKERS)
      expect(phoneBox(fieldname), fieldname).toBeTruthy()
    await setWidth(1440)
    for (const fieldname of PICKERS)
      expect(phoneBox(fieldname), fieldname).toBeFalsy()
    // the kit's own controls stay where they are
    expect(field('next_step').querySelector('input')).toBeTruthy()
  })

  it("keeps the kit's control in a panel row, a grid cell and a read-only field", () => {
    const field = { fieldtype: 'Link' }
    expect(usesPhoneSheet({ field })).toBe(true)
    expect(usesPhoneSheet({ field, panel: true })).toBe(false)
    expect(usesPhoneSheet({ field, row: {} })).toBe(false)
    expect(usesPhoneSheet({ field: { readOnly: true } })).toBe(false)
  })

  it('picks a Link from its sheet: the search, the pick and the change event', async () => {
    call.mockImplementation(async (method) =>
      method === 'frappe.desk.search.search_link'
        ? [{ value: 'IND-7', label: 'Banking' }]
        : null,
    )
    const record = await openForm(
      `export default { fields: { industry: { onChange(page, value) { page.doc.next_step = 'Picked ' + value } } } }`,
    )
    expect(phoneBox('industry').textContent).toContain('Retail')
    phoneBox('industry').click()
    await settle()
    sheetButton('Banking').click()
    await settle()
    expect(record.document.doc.industry).toBe('IND-7')
    expect(record.document.doc.next_step).toBe('Picked IND-7')
    // the picked option labels its value
    expect(phoneBox('industry').textContent).toContain('Banking')
  })

  it('names the field to set in a Dynamic Link with no type, and opens once it is set', async () => {
    // TODO: always expect the reason once CRM's frappe pin has useDynamicLinkType
    const reason = fields.useDynamicLinkType ? 'Set Link Type first' : 'Select'
    const record = await openForm(null)
    expect(phoneBox('linked').disabled).toBe(true)
    expect(phoneBox('linked').textContent).toContain(reason)
    record.document.doc.link_doctype = 'CRM Deal'
    await settle()
    expect(phoneBox('linked').disabled).toBe(false)
    expect(phoneBox('linked').textContent).toContain('Select')
  })

  it('takes a typed Autocomplete value and a Datetime with its time', async () => {
    const record = await openForm(null)
    phoneBox('color').click()
    await settle()
    const search = document.querySelector(
      '[role="dialog"] input[type="search"]',
    )
    search.value = 'Teal'
    search.dispatchEvent(new Event('input', { bubbles: true }))
    await settle()
    sheetButton('Use "Teal"').click()
    await settle()
    expect(record.document.doc.color).toBe('Teal')

    phoneBox('call_at').click()
    await settle()
    const sheet = [...document.querySelectorAll('[role="dialog"]')].at(-1)
    const day = [...sheet.querySelectorAll('[role="gridcell"], button')].find(
      (cell) => cell.textContent.trim() === '15',
    )
    day.click()
    const time = sheet.querySelector('input[type="time"]')
    time.value = '09:30'
    time.dispatchEvent(new Event('input', { bubbles: true }))
    await settle()
    sheetButton('Done').click()
    await settle()
    expect(record.document.doc.call_at).toMatch(/^\d{4}-\d{2}-15 09:30:00$/)
  })
})

describe('page script properties in the phone Details sheet', () => {
  const SCRIPT = `export default { fields: {
    status: { label: 'Stage', description: 'Where the deal stands', reqd: true, options: [{ label: 'Open deal', value: 'Open' }, 'Won'] },
    website: { hidden: true },
    next_step: { read_only: true },
    industry: { label: 'Sector', filters: { region: 'Asia' } },
    close_date: { placeholder: 'When it closes' },
  } }`

  it('sets label, description, reqd, options, placeholder, hidden and read_only', async () => {
    const record = await openSheet(SCRIPT)
    record.document.doc.close_date = ''
    await settle()
    const status = field('status')
    expect(status.querySelector('[data-slot="label"]').textContent).toContain(
      'Stage',
    )
    expect(status.querySelector('[data-slot="label"]').textContent).toContain(
      '*',
    )
    expect(status.textContent).toContain('Where the deal stands')
    expect(phoneBox('status').textContent).toContain('Open deal')
    expect(field('website')).toBeNull()
    expect(field('next_step').querySelector('input')).toBeNull()
    expect(field('industry').textContent).toContain('Sector')
    expect(phoneBox('close_date').textContent).toContain('When it closes')
  })

  it('offers the options a script set, and searches a Link with its filters', async () => {
    await openSheet(SCRIPT)
    phoneBox('status').click()
    await settle()
    expect(sheetButton('Open deal')).toBeTruthy()
    expect(sheetButton('Won')).toBeTruthy()
    phoneBox('industry').click()
    await settle()
    expect(call).toHaveBeenCalledWith(
      'frappe.desk.search.search_link',
      expect.objectContaining({
        doctype: 'CRM Industry',
        filters: { region: 'Asia' },
      }),
    )
  })

  it('leaves out the column the side panel emptied', async () => {
    const panel = [
      {
        name: 'panel',
        label: 'Overview',
        columns: [{ name: 'p', fields: [{ fieldname: 'territory' }] }],
      },
    ]
    await openSheet(null, panel)
    const basics = field('status').closest('.section')
    expect(basics.querySelectorAll('.column')).toHaveLength(1)
    expect(
      document.querySelectorAll('.field[data-fieldname="territory"]'),
    ).toHaveLength(1)
  })
})

describe('the row sheet on a phone', () => {
  const SCRIPT = `export default { fields: {
    'rows.qty': { label: 'Quantity', read_only: true },
    'rows.region': { filters: { region: 'Asia' } },
    rows: { onRowAdd(page, row) { row.item = 'New ' + row.idx; row.qty = (row.qty || 0) + 1 } },
  } }`

  it("draws the kit's cards with a column's script properties", async () => {
    await openSheet(SCRIPT)
    const cards = field('rows').querySelectorAll('[data-table-card]')
    expect(cards).toHaveLength(1)
    expect(cards[0].textContent).toContain('A')
    expect(cards[0].textContent).toContain('Quantity')
  })

  it("opens a row's sheet with the script's properties and CRM's pickers", async () => {
    await openSheet(SCRIPT)
    field('rows').querySelector('[data-table-card]').click()
    await settle()
    const sheet = document.querySelector('[data-row-sheet]')
    expect(field('qty', sheet).textContent).toContain('Quantity')
    expect(field('qty', sheet).querySelector('input')).toBeNull()
    const region = field('region', sheet).querySelector(
      'button[aria-haspopup="dialog"]',
    )
    region.click()
    await settle()
    expect(call).toHaveBeenCalledWith(
      'frappe.desk.search.search_link',
      expect.objectContaining({
        doctype: 'CRM Territory',
        filters: { region: 'Asia' },
      }),
    )
  })

  it("adds a row whose onRowAdd runs, and opens the new row's sheet", async () => {
    const record = await openSheet(SCRIPT)
    ;[...field('rows').querySelectorAll('button')]
      .find((button) => button.textContent.includes('Add Row'))
      .click()
    await settle()
    expect(record.document.doc.rows).toHaveLength(2)
    // CRM's stamp, then onRowAdd once (it counts its runs in qty)
    expect(record.document.doc.rows[1]).toMatchObject({
      name: expect.any(String),
      __islocal: true,
      doctype: 'GR Row',
      parentfield: 'rows',
      parenttype: record.document.doc.doctype,
      item: 'New 2',
      qty: 1,
    })
    expect(document.querySelector('[data-row-sheet]')).toBeTruthy()
  })
})

describe('required fields on a failed save', () => {
  const SCRIPT = `export default { fields: { status: { reqd: true, label: 'Stage' }, industry: { reqd: true } } }`

  async function saveEmpty(open) {
    const record = await open(SCRIPT)
    record.document.doc.status = ''
    record.document.doc.industry = ''
    await settle()
    await record.document.save.submit()
    await settle()
    await settle()
    return record
  }

  it('marks each missing field and lands on the first, on a phone', async () => {
    const record = await saveEmpty(openSheet)
    expect(saved).not.toHaveBeenCalled()
    expect(field('status').textContent).toContain('Stage is required')
    expect(field('industry').textContent).toContain('Industry is required')
    expect(field('status').contains(document.activeElement)).toBe(true)
    // a value clears its mark
    record.document.doc.status = 'Open'
    await settle()
    expect(field('status').textContent).not.toContain('is required')
    expect(field('industry').textContent).toContain('Industry is required')
  })

  it("marks a child row's missing cell on its card", async () => {
    const record = await openSheet(
      `export default { fields: { 'rows.qty': { reqd: true } } }`,
    )
    record.document.doc.rows[0].qty = null
    await record.document.save.submit()
    await settle()
    expect(saved).not.toHaveBeenCalled()
    expect(
      field('rows').querySelector('[data-table-card][aria-invalid="true"]'),
    ).toBeTruthy()
  })

  it('marks them on desktop too', async () => {
    await setWidth(1440)
    await saveEmpty(openForm)
    expect(saved).not.toHaveBeenCalled()
    expect(field('status').textContent).toContain('Stage is required')
    expect(field('status').contains(document.activeElement)).toBe(true)
  })
})

describe('required fields in an action form', () => {
  it('marks a missing field and lands on it before any insert', async () => {
    const ActionFormDialog = (
      await import('@/components/Modals/ActionFormDialog.vue')
    ).default
    const submit = vi.fn()
    host = document.createElement('div')
    document.body.appendChild(host)
    app = createApp({
      render: () =>
        h(ActionFormDialog, { form: { doctype: 'GR Ticket' }, submit }),
    })
    app.config.globalProperties.__ = globalThis.__
    app.component('Button', Button)
    app.mount(host)
    await settle()
    sheetButton('Create').click()
    await settle()
    await settle()
    expect(submit).not.toHaveBeenCalled()
    expect(field('title').textContent).toContain('Title is required')
    expect(field('title').contains(document.activeElement)).toBe(true)
    // one message: the field's, as the old create dialogs showed one
    expect(document.body.textContent).not.toContain('Mandatory fields')
    // a default, a read-only field and one its depends_on hides are not asked for
    for (const fieldname of ['stage', 'code', 'reason'])
      expect(field(fieldname)?.textContent ?? '').not.toContain('is required')
  })

  it("runs an old-format script's onBeforeCreate before the required check", async () => {
    const ActionFormDialog = (
      await import('@/components/Modals/ActionFormDialog.vue')
    ).default
    const record = useDocument('GR Request')
    listResources['GR Request:Form'].onSuccess([
      {
        name: 'old',
        dt: 'GR Request',
        view: 'Form',
        script: `class GRRequest { onBeforeCreate() { this.doc.title = 'From the script' } }`,
      },
    ])
    await record.setupFormScript()
    const submit = vi.fn()
    app?.unmount()
    host = document.createElement('div')
    document.body.appendChild(host)
    app = createApp({
      render: () =>
        h(ActionFormDialog, { form: { doctype: 'GR Request' }, submit }),
    })
    app.config.globalProperties.__ = globalThis.__
    app.component('Button', Button)
    app.mount(host)
    await settle()
    sheetButton('Create').click()
    await settle()
    await settle()
    expect(submit).toHaveBeenCalledWith(
      expect.objectContaining({ title: 'From the script' }),
      expect.anything(),
    )
  })
})
