// CRM's grid on the field kit: inline cells, the row dialog and the column settings, with a
// page script's column and row properties and events, through useDocument and FieldLayout.
import { createApp, h, nextTick, provide, reactive, ref } from 'vue'

const call = vi.hoisted(() => vi.fn(async () => null))
const saved = vi.hoisted(() => vi.fn(async () => 'saved'))
const toastError = vi.hoisted(() => vi.fn())
const listResources = vi.hoisted(() => ({}))
const gridViews = vi.hoisted(() => ({}))
const manager = vi.hoisted(() => ({ value: false }))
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
  territory: 'India',
  organization: 'Acme',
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
  locked: [{ name: 'l1', idx: 1, item: 'Fixed', parentfield: 'locked' }],
  every: [{ name: 'e1', idx: 1, data: 'Text', parentfield: 'every' }],
  contacts: [{ name: 'c1', idx: 1, contact: 'jane', parentfield: 'contacts' }],
}))

vi.mock('frappe-ui', async (original) => {
  const { defineComponent, h, ref } = await import('vue')
  // the real menus open in a portal on pointer events; these draw their items as buttons
  const items = (options) =>
    options.map((o) =>
      h('button', { 'data-menu-item': o.label, onClick: o.onClick }, o.label),
    )
  return {
    ...(await original()),
    Dropdown: defineComponent({
      props: ['options'],
      setup:
        (props, { slots }) =>
        () =>
          h('div', { 'data-dropdown': '' }, [
            slots.default?.(),
            ...items(props.options),
          ]),
    }),
    ContextMenu: defineComponent({
      props: ['options'],
      setup(props, { slots }) {
        const open = ref(false)
        return () =>
          h('div', { onContextmenu: () => (open.value = true) }, [
            slots.default?.(),
            open.value ? items(props.options) : null,
          ])
      },
    }),
    toast: { error: toastError, success: vi.fn() },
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
        data: options.cache?.[0] === 'Grid Row' ? ROW_TABS : null,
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
  }
})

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
    getUser: (name) => ({ name, full_name: 'Jane Sales', role: 'Sales User' }),
    isManager: () => manager.value,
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
// the phone's row sheet, as GridCardsPhone opens it
vi.mock('@/components/Controls/GridRowModal.vue', async () => {
  const { defineComponent, h } = await import('vue')
  return {
    default: defineComponent({
      props: ['index', 'data'],
      setup: (props) => () =>
        h('div', { class: 'row-sheet' }, `${props.index}:${props.data?.item}`),
    }),
  }
})

const make = (fieldtype, extra = {}) => ({
  fieldname: fieldtype.toLowerCase().replace(/ /g, '_'),
  fieldtype,
  label: fieldtype,
  in_list_view: 1,
  ...extra,
})
const ROW_FIELDS = vi.hoisted(() => [
  { fieldname: 'item', fieldtype: 'Data', label: 'Item', in_list_view: 1 },
  { fieldname: 'qty', fieldtype: 'Int', label: 'Qty', in_list_view: 1 },
  {
    fieldname: 'region',
    fieldtype: 'Link',
    label: 'Region',
    options: 'CRM Territory',
    in_list_view: 1,
    link_filters:
      '[["CRM Territory","parent_territory","=","eval:parent.territory"],["CRM Territory","name","!=","eval:doc.item"]]',
  },
  { fieldname: 'code', fieldtype: 'Code', label: 'Code' },
  { fieldname: 'rate', fieldtype: 'Currency', label: 'Rate', reqd: 1 },
  {
    fieldname: 'note',
    fieldtype: 'Data',
    label: 'Note',
    depends_on: 'eval:doc.item == "Show"',
  },
])
// the Grid Row layout CRM keeps for the row dialog
const ROW_TABS = vi.hoisted(() => [
  {
    name: 'row_tab',
    sections: [
      {
        name: 'row_section',
        label: 'Row details',
        columns: [{ name: 'c', fields: ROW_FIELDS }],
      },
    ],
  },
])
const EVERY = [
  make('Data'),
  make('Small Text'),
  make('Int'),
  make('Float'),
  make('Currency'),
  make('Percent'),
  make('Check'),
  make('Select', { options: 'Open\nWon' }),
  make('Link', { options: 'CRM Territory' }),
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
  make('Text Editor'),
  make('Code'),
  make('JSON'),
  make('Button'),
  { ...make('Link'), fieldname: 'owner_user', options: 'User' },
]
const TABLES = vi.hoisted(() => ({
  rows: {
    fieldname: 'rows',
    fieldtype: 'Table',
    label: 'Rows',
    options: 'GR Row',
  },
  locked: {
    fieldname: 'locked',
    fieldtype: 'Table',
    label: 'Locked',
    options: 'GR Locked',
  },
  every: {
    fieldname: 'every',
    fieldtype: 'Table',
    label: 'Every',
    options: 'GR Every',
  },
  contacts: {
    fieldname: 'contacts',
    fieldtype: 'Table',
    label: 'Contacts',
    options: 'CRM Contacts',
  },
}))
const doctypesMeta = vi.hoisted(() => {
  const metas = {
    'GR Record': {
      fields: [
        { fieldname: 'territory', fieldtype: 'Data', label: 'Territory' },
        ...Object.values(TABLES),
      ],
    },
    'GR Row': { fields: ROW_FIELDS, editable_grid: 1 },
    'GR Locked': {
      fields: [ROW_FIELDS[0], ROW_FIELDS[1]],
      editable_grid: 0,
    },
    'GR Every': { fields: [], editable_grid: 1 },
    'CRM Contacts': {
      fields: [
        {
          fieldname: 'contact',
          fieldtype: 'Link',
          label: 'Contact',
          options: 'Contact',
          in_list_view: 1,
        },
      ],
      editable_grid: 1,
    },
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
doctypesMeta['GR Every'].fields = EVERY
vi.mock('@/stores/meta', () => ({
  getMeta: (doctype) => ({
    doctypesMeta,
    doctypeMeta: { value: doctypesMeta[doctype] },
    getGridViewSettings: () => gridViews[doctype] || {},
    getFields: () => doctypesMeta[doctype]?.fields || [],
    saveUserSettings: vi.fn(),
  }),
}))

const { Button } = await import('frappe-ui')
const { useDocument } = await import('@/data/document')
const FieldLayout = (await import('@/components/FieldLayout/FieldLayout.vue'))
  .default

globalThis.CSS ??= { escape: (text) => text }
Element.prototype.scrollIntoView ??= () => {}

let opened = 0
let app
let host

// opens a record of a new 'GR Record <n>' doctype with a page script, its Details drawing `tables`
async function openGrid(source, tables = ['rows'], doctype) {
  doctype ??= `GR Record ${++opened}`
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
  const tabs = [
    {
      name: 't',
      sections: [
        {
          name: 's',
          columns: [{ name: 'c', fields: tables.map((t) => TABLES[t]) }],
        },
      ],
    },
  ]
  host = document.createElement('div')
  document.body.appendChild(host)
  app = createApp({
    render: () => h(FieldLayout, { tabs, doctype, docname: 'GR-1', data: {} }),
  })
  app.config.globalProperties.__ = globalThis.__
  app.component('Button', Button)
  app.mount(host)
  await settle()
  return record
}

// the contact cell's Link searches as it takes focus: one search per section
async function contactSearches() {
  call.mockClear()
  cell('c1', 'contact').querySelector('input').focus()
  await settle()
  return call.mock.calls
    .filter(([method]) => method === 'frappe.desk.search.search_link')
    .map(([, params]) => params.filters ?? {})
}

async function settle() {
  for (let i = 0; i < 4; i++) await nextTick()
  await new Promise((resolve) => setTimeout(resolve))
}

const row = (name) => host.querySelector(`.grid-row[data-name="${name}"]`)
const cell = (rowName, fieldname) =>
  row(rowName).querySelector(`.grid-cell[data-fieldname="${fieldname}"]`)
// the header's column labels
const headers = (table = 'rows') =>
  [
    ...host.querySelectorAll(
      `.field[data-fieldname="${table}"] .grid-scroller > div:first-child > [title]`,
    ),
  ].map((el) => el.getAttribute('title'))
const button = (label, root = host) =>
  [...root.querySelectorAll('button')].find((b) =>
    b.textContent.trim().startsWith(label),
  )
// the row dialog draws in a portal on the body
const dialogField = (fieldname) =>
  document.body.querySelector(
    `[role="dialog"] .field[data-fieldname="${fieldname}"]`,
  )

async function type(input, value) {
  input.value = value
  input.dispatchEvent(new Event('input', { bubbles: true }))
  input.dispatchEvent(new Event('change', { bubbles: true }))
  input.dispatchEvent(new Event('blur', { bubbles: true }))
  await settle()
}

async function openRowDialog(rowName) {
  button('Edit', row(rowName)).click()
  await settle()
}

beforeEach(() => {
  call.mockReset().mockResolvedValue([])
  saved.mockClear()
  toastError.mockClear()
  manager.value = false
  for (const key of Object.keys(gridViews)) delete gridViews[key]
  vi.spyOn(console, 'warn').mockImplementation(() => {})
})
afterEach(() => {
  app?.unmount()
  host?.remove()
  document.body.innerHTML = ''
  vi.restoreAllMocks()
})

describe('page script properties and events on the grid', () => {
  const SCRIPT = `export default { fields: {
    'rows.qty': { read_only: (page) => true, label: 'Quantity' },
    'rows.region': { hidden: (page) => true },
    'rows.item': { onChange(page, row, value, old) { row.qty = old === 'A' ? 9 : 0 } },
    rows: {
      onRowAdd(page, row) { row.item = 'New ' + row.idx },
      onRowRemove(page, row) { page.doc.territory = 'Removed ' + row.item },
    },
  } }`

  it("sets a column's properties on every row", async () => {
    await openGrid(SCRIPT)
    expect(headers()).toContain('Quantity')
    expect(headers()).not.toContain('Region')
    for (const name of ['r1', 'r2']) {
      expect(cell(name, 'qty').querySelector('input')).toBeNull()
      expect(cell(name, 'qty').textContent).toBeTruthy()
      expect(cell(name, 'item').querySelector('input')).toBeTruthy()
    }
  })

  it("sets a row's own properties on its cell (old API's table.column:row)", async () => {
    const record = await openGrid(SCRIPT)
    record.document.fieldPropertyOverrides['rows.item:r2'] = {
      read_only: true,
    }
    await settle()
    expect(cell('r1', 'item').querySelector('input')).toBeTruthy()
    expect(cell('r2', 'item').querySelector('input')).toBeNull()
    expect(cell('r2', 'item').textContent).toContain('B')
  })

  it("runs a column's onChange with its row and the old value", async () => {
    const record = await openGrid(SCRIPT)
    await type(cell('r1', 'item').querySelector('input'), 'A2')
    const [first] = record.document.doc.rows
    expect(first.item).toBe('A2')
    expect(first.qty).toBe(9)
  })

  it('runs onRowAdd with a row CRM can address, and onRowRemove with the removed row', async () => {
    const record = await openGrid(SCRIPT)
    button('Add Row').click()
    await settle()
    const added = record.document.doc.rows[2]
    expect(added).toMatchObject({
      idx: 3,
      item: 'New 3',
      __islocal: true,
      parentfield: 'rows',
      doctype: 'GR Row',
      parenttype: record.document.doc.doctype,
    })
    expect(added.name).toBeTruthy()

    row('r1').querySelector('[role="checkbox"], input[type="checkbox"]').click()
    await settle()
    button('Delete').click()
    await settle()
    expect(record.document.doc.rows.map((r) => r.name)).toEqual([
      'r2',
      added.name,
    ])
    expect(record.document.doc.rows.map((r) => r.idx)).toEqual([1, 2])
    expect(record.document.doc.territory).toBe('Removed A')
  })

  it("pastes a block into new rows over the script's onRowAdd defaults", async () => {
    const record = await openGrid(SCRIPT)
    const input = cell('r2', 'item').querySelector('input')
    const clipboardData = new DataTransfer()
    clipboardData.setData('text/plain', 'Kiwis\nFigs')
    const paste = new Event('paste', { bubbles: true })
    paste.clipboardData = clipboardData
    input.dispatchEvent(paste)
    await settle()
    await settle()
    expect(record.document.doc.rows.map((r) => r.item)).toEqual([
      'A',
      'Kiwis',
      'Figs',
    ])
    expect(record.document.doc.rows[2]).toMatchObject({
      idx: 3,
      __islocal: true,
    })
  })

  it("uses a script's column and row filters in a cell, in place of the DocField's", async () => {
    const record = await openGrid(null)
    record.document.fieldPropertyOverrides['rows.region'] = {
      link_filters: { region_type: 'City' },
    }
    record.document.fieldPropertyOverrides['rows.region:r2'] = {
      link_filters: { region_type: 'Town' },
    }
    await settle()
    for (const [name, type] of [
      ['r1', 'City'],
      ['r2', 'Town'],
    ]) {
      call.mockClear()
      cell(name, 'region').querySelector('button, input').click()
      await settle()
      expect(call).toHaveBeenCalledWith(
        'frappe.desk.search.search_link',
        expect.objectContaining({ filters: { region_type: type } }),
      )
    }
  })

  it("keeps a typed cell's old value while another cell of its row commits", async () => {
    const record = await openGrid(`export default { fields: {
      'rows.item': { onChange(page, row) { row.rate = 5 } },
      'rows.qty': { onChange(page, row, value, old) { page.doc.territory = old + ' > ' + value } },
    } }`)
    const qty = cell('r1', 'qty').querySelector('input')
    qty.value = '7'
    qty.dispatchEvent(new Event('input', { bubbles: true }))
    await type(cell('r1', 'item').querySelector('input'), 'A2')
    expect(record.document.doc.rows[0].rate).toBe(5)
    await type(cell('r1', 'qty').querySelector('input'), '7')
    expect(record.document.doc.territory).toBe('1 > 7')
  })

  it("resolves a cell Link's filters against its row and the record", async () => {
    await openGrid(null)
    for (const [name, item] of [
      ['r1', 'A'],
      ['r2', 'B'],
    ]) {
      call.mockClear()
      cell(name, 'region').querySelector('button, input').click()
      await settle()
      expect(call).toHaveBeenCalledWith(
        'frappe.desk.search.search_link',
        expect.objectContaining({
          doctype: 'CRM Territory',
          filters: { parent_territory: ['=', 'India'], name: ['!=', item] },
        }),
      )
    }
  })
})

describe('the row dialog', () => {
  it('reads the live row, so a depends_on field shows as its condition is typed', async () => {
    await openGrid(null)
    await openRowDialog('r1')
    expect(dialogField('note')).toBeNull()
    await type(dialogField('item').querySelector('input'), 'Show')
    expect(dialogField('note')).toBeTruthy()
  })

  const SCRIPT = `export default { fields: {
    'rows.qty': { read_only: (page) => true, label: 'Quantity' },
    'rows.item': { onChange(page, row, value, old) { row.qty = old === 'A' ? 9 : 0 } },
  } }`

  it("draws the Grid Row layout with a column's and a row's own properties", async () => {
    const record = await openGrid(SCRIPT)
    record.document.fieldPropertyOverrides['rows.code:r1'] = { hidden: true }
    await settle()
    await openRowDialog('r1')
    expect(document.body.textContent).toContain('Row details')
    expect(dialogField('qty').textContent).toContain('Quantity')
    expect(dialogField('qty').querySelector('input')).toBeNull()
    expect(dialogField('code')).toBeNull()
    expect(dialogField('rate')).toBeTruthy()
  })

  it("runs the column's onChange with its row and the old value", async () => {
    const record = await openGrid(SCRIPT)
    await openRowDialog('r1')
    await type(dialogField('item').querySelector('input'), 'A2')
    expect(record.document.doc.rows[0]).toMatchObject({ item: 'A2', qty: 9 })
  })
})

describe('every fieldtype in a grid cell', () => {
  it('draws each fieldtype through the kit, in its column', async () => {
    await openGrid(null, ['every'])
    for (const { fieldname, fieldtype } of EVERY) {
      const found = cell('e1', fieldname)
      expect(found, fieldtype).toBeTruthy()
      expect(found.dataset.fieldtype, fieldtype).toBe(
        fieldname === 'owner_user' ? 'User' : fieldtype,
      )
    }
    expect(cell('e1', 'data').querySelector('input').value).toBe('Text')
    // read only, as the Read Only fieldtype always is
    expect(cell('e1', 'read_only').querySelector('input')).toBeNull()
    // the editors that do not fit a cell show a summary and edit in the dialog
    expect(cell('e1', 'text_editor').querySelector('.ProseMirror')).toBeNull()
    expect(button('Button', cell('e1', 'button'))).toBeTruthy()
  })

  it("searches a Deal's contact column by section: its organization's contacts, then the rest", async () => {
    await openGrid(null, ['contacts'], 'CRM Deal')
    const searches = await contactSearches()
    expect(searches).toContainEqual({ company_name: 'Acme' })
    expect(searches.some((filters) => !filters.company_name)).toBe(true)
  })

  it("searches a Deal's contacts in one list when it has no organization", async () => {
    const record = await openGrid(null, ['contacts'], 'CRM Deal')
    record.document.doc.organization = ''
    try {
      await settle()
      const searches = await contactSearches()
      expect(searches.length).toBeGreaterThan(0)
      expect(searches.every((filters) => !filters.company_name)).toBe(true)
    } finally {
      record.document.doc.organization = 'Acme'
    }
  })
})

describe('required child rows', () => {
  it('stops the save and names each empty required cell by its row', async () => {
    const record = await openGrid(null)
    await record.document.save.submit()
    expect(saved).not.toHaveBeenCalled()
    expect(toastError).toHaveBeenCalledWith(
      expect.stringContaining('Rate in Rows row 1, Rate in Rows row 2'),
    )
  })

  it("follows a script's column and row reqd", async () => {
    const record = await openGrid(null)
    record.document.fieldPropertyOverrides['rows.rate'] = { reqd: false }
    record.document.fieldPropertyOverrides['rows.item:r2'] = { reqd: true }
    record.document.doc.rows[1].item = ''
    await record.document.save.submit()
    expect(toastError).toHaveBeenCalledWith(
      expect.stringContaining('Item in Rows row 2'),
    )
    expect(toastError.mock.calls[0][0]).not.toContain('Rate')
  })
})

describe('editable_grid off', () => {
  it('draws the cells read only and edits a row in its dialog', async () => {
    const record = await openGrid(null, ['locked'])
    expect(cell('l1', 'item').querySelector('input')).toBeNull()
    expect(cell('l1', 'item').textContent).toContain('Fixed')
    await openRowDialog('l1')
    await type(dialogField('item').querySelector('input'), 'Moved')
    expect(record.document.doc.locked[0].item).toBe('Moved')
  })

  it("keeps the cells read only whatever a row's script property says", async () => {
    const record = await openGrid(null, ['locked'])
    record.document.fieldPropertyOverrides['locked.item:l1'] = {
      read_only: false,
    }
    await settle()
    expect(cell('l1', 'item').querySelector('input')).toBeNull()
  })

  it('opens the row dialog on a row click, and the dialog edits', async () => {
    const record = await openGrid(null, ['locked'])
    cell('l1', 'item').click()
    await settle()
    const input = dialogField('item').querySelector('input')
    expect(input.disabled).toBe(false)
    await type(input, 'Clicked')
    expect(record.document.doc.locked[0].item).toBe('Clicked')
  })
})

describe('the settings gear', () => {
  it('opens the column editor from the grid header', async () => {
    await openGrid(null)
    const gear = host.querySelector(
      '.field[data-fieldname="rows"] .lucide-settings',
    )
    expect(gear).toBeTruthy()
    gear.closest('button').click()
    await settle()
    expect(document.body.textContent).toContain('Edit Grid Fields Layout')
  })

  it("offers a manager the row dialog's layout too", async () => {
    manager.value = true
    await openGrid(null)
    const menu = host.querySelector(
      '.field[data-fieldname="rows"] [data-dropdown]',
    )
    expect(button('Edit Grid Fields', menu)).toBeTruthy()
    expect(button('Edit Row Layout', menu)).toBeTruthy()
  })

  it('draws the columns the user picked, at their saved widths', async () => {
    gridViews['GR Row'] = [
      { fieldname: 'qty', columns: 4 },
      { fieldname: 'code', columns: 1 },
    ]
    await openGrid(null)
    expect(headers()).toEqual(['Qty', 'Code'])
    const header = host.querySelector(
      '.field[data-fieldname="rows"] .grid-scroller > div',
    )
    expect(header.style.gridTemplateColumns).toContain('minmax(200px, 200fr)')
    expect(header.style.gridTemplateColumns).toContain('minmax(60px, 60fr)')
  })
})

describe('the phone grid', () => {
  it('adds a row CRM can address, runs onRowAdd on it and opens it', async () => {
    const GridCardsPhone = (
      await import('@/components/Controls/GridCardsPhone.vue')
    ).default
    const onRowAdd = vi.fn()
    const rows = ref([{ name: 'r1', idx: 1, item: 'A' }])
    host = document.createElement('div')
    document.body.appendChild(host)
    app = createApp({
      setup() {
        provide('triggerOnRowAdd', onRowAdd)
        provide('fieldPropertyOverrides', ref({ 'rows.qty': { hidden: true } }))
        return () =>
          h(GridCardsPhone, {
            modelValue: rows.value,
            'onUpdate:modelValue': (value) => (rows.value = value),
            doctype: 'GR Row',
            parentDoctype: 'GR Record',
            parentFieldname: 'rows',
          })
      },
    })
    app.config.globalProperties.__ = globalThis.__
    app.component('Button', Button)
    app.mount(host)
    await settle()
    expect(host.textContent).not.toContain('Qty')
    button('Add Row').click()
    await settle()
    const added = rows.value[1]
    expect(added).toMatchObject({
      idx: 2,
      __islocal: true,
      parentfield: 'rows',
    })
    expect(onRowAdd).toHaveBeenCalledWith(added)
    expect(host.querySelector('.row-sheet').textContent).toBe('1:')
  })
})
