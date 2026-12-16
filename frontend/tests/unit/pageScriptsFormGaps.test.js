// What CRM's own record files need of a record page script: activityTabs and
// timelineRows, the properties only CRM's files set, a field onChange that
// stops its change, afterSave's changed fields, and a Kanban drop that saves
// as the header's status picker does.
import { nextTick, reactive } from 'vue'

const listResources = {}
const call = vi.fn(async () => null)
const toast = vi.hoisted(() => ({
  error: vi.fn(),
  success: vi.fn(),
  info: vi.fn(),
}))

// as frappe-ui's document resource: a save sends the changed fields and
// calls setValue.onSuccess while it still loads
function documentResource(options) {
  const resource = reactive({
    doc: { status: 'Open', name: options.name, doctype: options.doctype },
    originalDoc: null,
    get: { loading: false, error: null },
    save: { loading: false, params: null, submit: () => save() },
    setValue: { loading: false },
    setValueDebounced: { loading: false },
    reload: vi.fn(async () => {}),
    setDoc: (doc) => (resource.doc = doc),
  })
  resource.originalDoc = JSON.parse(JSON.stringify(resource.doc))
  async function save() {
    const fieldname = Object.fromEntries(
      Object.entries(resource.doc).filter(
        ([key, value]) => resource.originalDoc[key] !== value,
      ),
    )
    if (!Object.keys(fieldname).length) return resource.doc
    resource.save.loading = true
    resource.save.params = { fieldname }
    call('frappe.client.set_value', fieldname)
    resource.originalDoc = JSON.parse(JSON.stringify(resource.doc))
    options.setValue.onSuccess(resource.doc)
    resource.save.loading = false
    return 'saved'
  }
  return resource
}

vi.mock('frappe-ui', () => ({
  createListResource: (options) => {
    listResources[`${options.filters.dt}:${options.filters.view}`] = options
    return reactive({
      data: undefined,
      loading: false,
      list: { promise: Promise.resolve() },
      fetch() {},
    })
  },
  createResource: () => ({ fetch() {}, reload() {}, data: null }),
  createDocumentResource: documentResource,
  call: (...args) => call(...args),
  toast,
}))
vi.mock('@/router', () => ({
  default: {
    push: vi.fn(),
    replace: vi.fn(),
    beforeEach() {},
    afterEach() {},
    onError() {},
  },
}))
vi.mock('@/stores/global', () => ({
  globalStore: () => ({ $dialog: vi.fn(), $socket: null, makeCall: vi.fn() }),
}))
vi.mock('@/composables/useAttachments', () => ({
  useAttachments: () => ({ trackOldFile() {}, processPendingDeletions() {} }),
}))
vi.mock('@/utils/dialogs', () => ({}))
vi.mock('@/composables/document', () => ({ createDocument: vi.fn() }))
const doctypesMeta = vi.hoisted(
  () =>
    new Proxy(
      {},
      {
        get: (_, doctype) =>
          doctype === 'FG Item'
            ? { fields: [{ fieldname: 'qty' }] }
            : {
                fields: [
                  { fieldname: 'status' },
                  { fieldname: 'address' },
                  { fieldname: 'deal_owner' },
                  {
                    fieldname: 'items',
                    fieldtype: 'Table',
                    options: 'FG Item',
                  },
                ],
              },
      },
    ),
)
vi.mock('@/stores/meta', () => ({
  getMeta: () => ({ doctypesMeta, doctypeMeta: { value: { fields: [] } } }),
}))

const { useDocument } = await import('@/data/document')
const { setRecordValue } = await import('@/data/recordValue')
const { problemLog } = await import('@/pageScripts/problems')

let opened = 0
// a record of a new 'FG Deal <n>' doctype with these CRM Form Script rows
async function open(...scripts) {
  const doctype = `FG Deal ${++opened}`
  const record = useDocument(doctype, 'FGD-1')
  listResources[`${doctype}:Form`].onSuccess(
    scripts.map((script, i) => ({
      name: `${doctype} script ${i}`,
      dt: doctype,
      view: 'Form',
      script: script.replaceAll('CLASS', doctype.replace(/\s+/g, '')),
      is_standard: 0,
    })),
  )
  await record.setupFormScript()
  await nextTick()
  return { ...record, doctype }
}

const codes = () => problemLog.list().map((p) => p.code)

beforeEach(() => {
  problemLog.clear()
  call.mockReset().mockResolvedValue(null)
  for (const show of Object.values(toast)) show.mockClear()
  vi.spyOn(console, 'error').mockImplementation(() => {})
  vi.spyOn(console, 'warn').mockImplementation(() => {})
})
afterEach(() => vi.restoreAllMocks())

describe('activityTabs and timelineRows', () => {
  it('writes the activity tabs and the timeline rows to their stores', async () => {
    const { document } = await open(`export default {
      activityTabs: ['calls', 'notes'],
      timelineRows: { visit: { row: { name: 'VisitRow' }, icon: 'lucide-map' } },
    }`)
    expect(document.activityTabs).toEqual(['calls', 'notes'])
    expect(document.timelineRows.visit.icon).toBe('lucide-map')
    expect(codes()).toEqual([])
  })
})

describe('body', () => {
  it("writes a dialog record's body to its store", async () => {
    const { document } = await open(`
      const Summary = { name: 'Summary' }
      export default { body: { component: Summary, props: { compact: true } } }`)
    expect(document.body).toEqual({
      component: { name: 'Summary' },
      props: { compact: true },
    })
    expect(codes()).toEqual([])
  })
})

describe("properties only CRM's own files set", () => {
  it('reach the header, quick actions, tabs, sections and fields as set', async () => {
    const { document } = await open(`
      const Card = { name: 'Card' }
      const commands = () => [{ label: 'Go' }]
      export default {
        header: {
          enrich: { component: Card, commands },
          convert: { label: 'Convert', primary: true, tooltip: (page) => 'For ' + page.doc.status, run() {} },
        },
        quickActions: { followUp: { label: 'Follow up', shortLabel: 'Follow', component: Card, props: (page) => ({ title: page.doc.status }), run() {} } },
        tabs: { events: { label: 'Events', icon: Card, component: Card, action: { label: 'Add', run() {} }, menuItem: { label: 'Event' } } },
        panelSections: { next: { label: '', title: 'Next', component: Card, glance: Card, phone: 'glance', count: (page) => page.doc.status.length, action: { label: 'Add' }, commands } },
        fields: { address: { create: (page) => (value) => page.doc.name + value } },
      }`)
    const [enrich, convert] = document.actions
    expect(enrich).toMatchObject({
      name: 'enrich',
      component: { name: 'Card' },
    })
    expect(enrich.commands()).toEqual([{ label: 'Go' }])
    expect(convert).toMatchObject({ primary: true, tooltip: 'For Open' })
    expect(document.quickActions[0]).toMatchObject({
      key: 'followUp',
      shortLabel: 'Follow',
      component: { name: 'Card' },
      props: { title: 'Open' },
    })
    expect(document.tabs[0]).toMatchObject({
      name: 'events',
      component: { name: 'Card' },
      icon: { name: 'Card' },
      action: { label: 'Add' },
      menuItem: { label: 'Event' },
    })
    expect(document.panelSections[0]).toMatchObject({
      title: 'Next',
      phone: 'glance',
      glance: { name: 'Card' },
      count: 4,
      action: { label: 'Add' },
    })
    expect(typeof document.panelSections[0].commands).toBe('function')
    // a field's function stays one; only handlers are left out
    expect(document.fieldPropertyOverrides.address.create('!')).toBe('FGD-1!')
    expect(codes()).toEqual([])
  })

  it('follows the record in a property that is a function of page', async () => {
    const { document } = await open(`export default {
      panelSections: { next: { label: 'Next', component: {}, count: (page) => page.doc.status.length } },
    }`)
    document.doc.status = 'Won'
    await nextTick()
    expect(document.panelSections[0].count).toBe(3)
  })
})

describe('a field onChange that stops its change', () => {
  it('puts the old value back on return false, with no toast', async () => {
    const record = await open(
      `export default { fields: { status: { onChange: (page, value) => value !== 'Lost' } } }`,
    )
    await record.triggerOnChange('status', 'Lost')
    expect(record.document.doc.status).toBe('Open')
    expect(toast.error).not.toHaveBeenCalled()
    await record.triggerOnChange('status', 'Won')
    expect(record.document.doc.status).toBe('Won')
  })

  it('puts the old value back on a throw, and shows its message', async () => {
    const record = await open(
      `export default { fields: { status: { onChange() { throw new Error('Not now') } } } }`,
    )
    await record.triggerOnChange('status', 'Lost')
    expect(record.document.doc.status).toBe('Open')
    expect(toast.error).toHaveBeenCalledWith('Not now')
    expect(codes()).toEqual([])
  })

  it('keeps the change on a bug, and lists the problem', async () => {
    const record = await open(
      `export default { fields: { status: { onChange(page) { page.doc.missing.field } } } }`,
    )
    await record.triggerOnChange('status', 'Lost')
    expect(record.document.doc.status).toBe('Lost')
    expect(toast.error).not.toHaveBeenCalled()
    expect(codes()).toEqual(['handler_failed'])
  })

  it('puts the old value back in a table row on return false or a throw', async () => {
    const record = await open(`export default { fields: { 'items.qty': {
      onChange(page, row, value) { if (value < 0) return false; if (value > 9) throw new Error('Too many') },
    } } }`)
    const row = { idx: 1, name: 'r1', doctype: 'FG Item', qty: 1 }
    record.document.doc.items = [row]
    await record.triggerOnChange('qty', -1, row)
    expect(row.qty).toBe(1)
    await record.triggerOnChange('qty', 10, row)
    expect(row.qty).toBe(1)
    expect(toast.error).toHaveBeenCalledWith('Too many')
    await record.triggerOnChange('qty', 3, row)
    expect(row.qty).toBe(3)
  })

  it('still lets a hook set the old value back itself', async () => {
    const record = await open(
      `export default { fields: { status: { onChange(page, value, oldValue) { page.doc.status = oldValue } } } }`,
    )
    await record.triggerOnChange('status', 'Lost')
    expect(record.document.doc.status).toBe('Open')
  })
})

describe('afterSave and a Kanban drop', () => {
  const tracking = `export default {
    fields: { status: { onChange(page, value) { if (value === 'Lost') { page.doc.deal_owner = 'a@b.com' } } } },
    beforeSave(page) { if (page.doc.status === 'Blocked') throw new Error('Blocked') },
    afterSave(page, changed) { page.call('after_save', { changed }) },
  }`

  it('gets the fieldnames the save wrote', async () => {
    const { document } = await open(tracking)
    document.doc.deal_owner = 'x@b.com'
    await document.save.submit()
    expect(toast.success).toHaveBeenCalledWith('Document updated successfully')
    await vi.waitFor(() =>
      expect(call).toHaveBeenCalledWith('after_save', {
        changed: ['deal_owner'],
      }),
    )
  })

  it("runs a drop as the header picker: the field's onChange, beforeSave, save, afterSave", async () => {
    const { doctype } = await open(tracking)
    expect(await setRecordValue(doctype, 'FGD-1', 'status', 'Lost')).toBe(true)
    expect(call).toHaveBeenCalledWith('frappe.client.set_value', {
      status: 'Lost',
      deal_owner: 'a@b.com',
    })
    await vi.waitFor(() =>
      expect(call).toHaveBeenCalledWith('after_save', {
        changed: ['status', 'deal_owner'],
      }),
    )
    // quiet, as a drop always was
    expect(toast.success).not.toHaveBeenCalled()
  })

  it('puts the card back when beforeSave stops the drop', async () => {
    const { doctype, document } = await open(tracking)
    expect(await setRecordValue(doctype, 'FGD-1', 'status', 'Blocked')).toBe(
      false,
    )
    expect(toast.error).toHaveBeenCalledWith('Blocked')
    expect(call).not.toHaveBeenCalledWith(
      'frappe.client.set_value',
      expect.anything(),
    )
    expect(document.doc.status).toBe('Open')
  })

  it("puts the card back when the column field's onChange stops the drop", async () => {
    const { doctype, document } = await open(
      `export default { fields: { status: { onChange: () => false } }, afterSave(page) { page.call('after_save') } }`,
    )
    expect(await setRecordValue(doctype, 'FGD-1', 'status', 'Lost')).toBe(false)
    expect(document.doc.status).toBe('Open')
    expect(call).not.toHaveBeenCalled()
  })
})
