// Page scripts (export default { ... }) on a record, through useDocument and
// the class runtime's controller list, next to class scripts.
import { nextTick, reactive } from 'vue'

const listResources = {}
const call = vi.fn(async () => null)
const frappeRequest = vi.fn(async () => null)
const router = vi.hoisted(() => ({
  push: vi.fn(),
  replace: vi.fn(),
  currentRoute: { value: { name: 'Deal', params: {}, hash: '' } },
  beforeEach() {},
  afterEach() {},
  onError() {},
}))
const formDialog = vi.hoisted(() => vi.fn())
const createDialog = vi.hoisted(() => vi.fn())
const toast = vi.hoisted(() => ({
  error: vi.fn(),
  success: vi.fn(),
  info: vi.fn(),
}))

// the resource a getScript call made, by `<doctype>:<view>`
const listData = {}

vi.mock('@/data/userLayout', () => ({
  USER_LAYOUT: 'user-layout',
  getUserLayout: () => ({
    data: {},
    fetched: true,
    promise: Promise.resolve(),
  }),
  hasUserLayout: (layout) => Boolean(layout) && Object.keys(layout).length > 0,
}))
vi.mock('frappe-ui', () => ({
  createListResource: (options) => {
    const key = `${options.filters.dt}:${options.filters.view}`
    listResources[key] = options
    listData[key] = reactive({
      data: undefined,
      loading: false,
      list: { promise: Promise.resolve() },
      fetch() {},
    })
    return listData[key]
  },
  createResource: () => ({ fetch() {}, reload() {}, data: null }),
  createDocumentResource: (options) =>
    reactive({
      doc: {
        ...structuredClone(DEAL),
        doctype: options.doctype,
        name: options.name,
      },
      save: { submit: vi.fn(async () => 'saved') },
      reload: vi.fn(),
      isDirty: false,
    }),
  call: (...args) => call(...args),
  frappeRequest: (...args) => frappeRequest(...args),
  toast,
}))
vi.mock('@/router', () => ({ default: router }))
vi.mock('@/stores/global', () => ({
  globalStore: () => ({ $dialog: vi.fn(), $socket: null, makeCall: vi.fn() }),
}))
vi.mock('@/stores/users', () => ({
  usersStore: () => ({ getUser: () => ({ role: 'Sales Manager' }) }),
}))
vi.mock('@/utils/session', () => ({ getSessionUser: () => 'jane@a.com' }))
vi.mock('@/utils/dialogs', () => ({ createDialog }))
vi.mock('@/utils/renderFieldLayoutDialog', () => ({
  renderFieldLayoutDialog: formDialog,
}))
vi.mock('@/composables/document', () => ({ createDocument: vi.fn() }))
vi.mock('@/composables/useAttachments', () => ({
  useAttachments: () => ({ trackOldFile() {}, processPendingDeletions() {} }),
}))
// every 'GR Deal <n>' doctype has GR Deal's fields
const doctypesMeta = vi.hoisted(() => {
  const metas = {
    'GR Deal': {
      fields: [
        { fieldname: 'status' },
        { fieldname: 'website' },
        { fieldname: 'deal_value' },
        { fieldname: 'probability' },
        { fieldname: 'expected_deal_value' },
        { fieldname: 'territory' },
        { fieldname: 'industry' },
        { fieldname: 'close_date' },
        { fieldname: 'recalculate', fieldtype: 'Button' },
        { fieldname: 'products', fieldtype: 'Table', options: 'GR Product' },
        { fieldname: 'total' },
      ],
    },
    'GR Product': {
      fields: [
        { fieldname: 'qty' },
        { fieldname: 'rate' },
        { fieldname: 'amount' },
      ],
    },
  }
  return new Proxy(metas, {
    get: (all, name) =>
      all[String(name).startsWith('GR Deal') ? 'GR Deal' : name],
  })
})
vi.mock('@/stores/meta', () => ({
  getMeta: () => ({
    doctypesMeta,
    doctypeMeta: { value: doctypesMeta['GR Deal'] },
  }),
}))

const DEAL = vi.hoisted(() => ({
  status: 'Open',
  deal_value: 100,
  probability: 10,
  products: [
    {
      idx: 1,
      name: 'r1',
      doctype: 'GR Product',
      parentfield: 'products',
      qty: 1,
      rate: 5,
      amount: 5,
    },
  ],
}))

const { useDocument } = await import('@/data/document')
const { getScript } = await import('@/data/script')
const { problemLog } = await import('@/pageScripts/problems')

let opened = 0
// opens a record of a new 'GR Deal <n>' doctype with these CRM Form Script
// sources; a function source gets the doctype's class name
async function open(...scripts) {
  return openRows(scripts.map((script) => ({ script })))
}

// rows in the order the server lists them, each `{ script, priority?, creation? }`
async function openRows(rows) {
  const doctype = `GR Deal ${++opened}`
  const className = doctype.replace(/\s+/g, '')
  const record = useDocument(doctype, 'GRD-1')
  listResources[`${doctype}:Form`].onSuccess(
    rows.map(({ script, ...row }, i) => ({
      name: `${doctype} script ${i}`,
      dt: doctype,
      view: 'Form',
      script: typeof script === 'function' ? script(className) : script,
      is_standard: 0,
      ...row,
    })),
  )
  await record.setupFormScript()
  await nextTick()
  return record
}

const problems = () => window.crm.scripts.problems()
const codes = () => problems().map((p) => p.code)

beforeEach(() => {
  problemLog.clear()
  call.mockReset().mockResolvedValue(null)
  frappeRequest.mockReset().mockResolvedValue(null)
  vi.spyOn(console, 'error').mockImplementation(() => {})
  vi.spyOn(console, 'warn').mockImplementation(() => {})
})
afterEach(() => vi.restoreAllMocks())

describe('header and quick actions', () => {
  it('adds a header action that follows the record', async () => {
    const { document } = await open(`export default {
      header: { visit: { label: 'Visit', icon: 'lucide-globe', hidden: (page) => !page.doc.website, run: (page) => page.openUrl(page.doc.website) } },
    }`)
    expect(document.actions ?? []).toEqual([])
    document.doc.website = 'https://acme.com'
    await nextTick()
    const openWindow = vi.spyOn(window, 'open').mockImplementation(() => null)
    expect(document.actions.map((a) => a.label)).toEqual(['Visit'])
    await document.actions[0].onClick()
    expect(openWindow).toHaveBeenCalledWith(
      'https://acme.com',
      '_blank',
      'noopener',
    )
  })

  it('turns items into a menu, and disables an action', async () => {
    const { document } = await open(`export default {
      header: { more: { label: 'More', items: { rescore: { label: 'Rescore', run() {} } } }, off: { label: 'Off', disabled: true, run() {} } },
    }`)
    expect(document.actions[0]).toMatchObject({
      buttonLabel: 'More',
      group: 'More',
    })
    expect(document.actions[0].items.map((i) => i.label)).toEqual(['Rescore'])
    expect(document.actions[1].disabled).toBe(true)
  })

  it('asks for input, then runs a method path with the record and reloads', async () => {
    formDialog.mockResolvedValue({ lost_reason: 'Price' })
    const { document } = await open(`export default {
      quickActions: { mark_lost: { label: 'Mark as lost', input: [{ fieldname: 'lost_reason', fieldtype: 'Data', reqd: 1 }], run: 'crm.api.mark_lost' } },
    }`)
    await document.quickActions[0].run()
    expect(formDialog).toHaveBeenCalledWith({
      title: 'Mark as lost',
      fields: expect.any(Array),
      defaults: {},
    })
    expect(call).toHaveBeenCalledWith('crm.api.mark_lost', {
      doctype: document.doc.doctype,
      name: document.doc.name,
      lost_reason: 'Price',
    })
    expect(document.reload).toHaveBeenCalled()
  })

  it('changes nothing when the input dialog or the confirm is cancelled', async () => {
    formDialog.mockResolvedValue(null)
    createDialog.mockImplementation((options) => options.onClose())
    const { document } = await open(`export default {
      quickActions: { a: { label: 'A', input: [{ fieldname: 'x' }], run: 'crm.api.a' }, b: { label: 'B', confirm: 'Sure?', run: 'crm.api.b' } },
    }`)
    await document.quickActions[0].run()
    await document.quickActions[1].run()
    expect(call).not.toHaveBeenCalled()
  })

  it('patches a built-in quick action', async () => {
    const { document } = await open(
      `export default { quickActions: { copy_link: { hidden: true } } }`,
    )
    expect(document.quickActions[0]).toMatchObject({
      key: 'copyLink',
      patch: true,
      condition: false,
    })
  })

  it('keeps a built-in quick action as it is when the patch says nothing of hidden', async () => {
    const { document } = await open(
      `export default { quickActions: { email: { label: 'Mail' } } }`,
    )
    expect(document.quickActions[0]).toMatchObject({
      key: 'email',
      label: 'Mail',
    })
    expect(document.quickActions[0].condition).toBeUndefined()
  })
})

describe('tabs, panel sections, statuses and order', () => {
  it('writes tabs, sections, statuses and order to the stores', async () => {
    const { document } = await open(`export default {
      tabs: { emails: { hidden: (page) => page.doc.status === 'Lost' }, deals: { label: 'Deals', linkedList: { doctype: 'CRM Deal', fieldname: 'organization' } }, score: { label: 'Score', render: (h, props) => h('div', props.doc.status) } },
      panelSections: { connections: { hidden: true }, links: { label: 'Links', opened: false, render: (h) => h('div') } },
      statuses: ['Open', 'Won'],
      order: { tabs: ['deals'], panelSections: ['links'] },
    }`)
    // frappe-ui's Tabs calls a condition, so a hidden tab's is a function
    const shown = (tab) => tab.condition?.() ?? true
    expect(document.tabs.map((t) => [t.name, shown(t)])).toEqual([
      ['emails', true],
      ['deals', true],
      ['score', true],
    ])
    expect(document.tabs[1].linkedList.doctype).toBe('CRM Deal')
    expect(document.tabs[2].component).toBeTruthy()
    expect(
      document.panelSections.map((s) => [s.name, s.condition, s.opened]),
    ).toEqual([
      ['connections', false, undefined],
      ['links', undefined, false],
    ])
    expect(document.statuses).toEqual(['Open', 'Won'])
    expect(document.tabOrder).toEqual(['deals'])
    expect(document.panelSectionOrder).toEqual(['links'])
    document.doc.status = 'Lost'
    await nextTick()
    expect(document.tabs[0].condition()).toBe(false)
  })

  it('lets the newer row win, whatever order the rows come in', async () => {
    const { document } = await openRows([
      {
        script: `export default { tabs: { emails: { label: 'New' } }, order: { tabs: ['notes'] } }`,
        creation: '2026-12-02 10:00:00',
      },
      {
        script: `export default { tabs: { emails: { label: 'Old' } }, order: { tabs: ['deals', 'notes'] } }`,
        creation: '2026-12-01 10:00:00',
      },
    ])
    expect(document.tabs.map((t) => t.label)).toEqual(['New'])
    expect(document.tabOrder).toEqual(['notes', 'deals'])
  })

  it('lets a higher priority win over a newer row', async () => {
    const { document } = await openRows([
      {
        script: `export default { tabs: { emails: { label: 'Old' } }, order: { tabs: ['deals', 'notes'] } }`,
        creation: '2026-12-01 10:00:00',
        priority: 1,
      },
      {
        script: `export default { tabs: { emails: { label: 'New' } }, order: { tabs: ['notes'] } }`,
        creation: '2026-12-02 10:00:00',
      },
    ])
    expect(document.tabs.map((t) => t.label)).toEqual(['Old'])
    expect(document.tabOrder).toEqual(['deals', 'notes'])
  })

  it('orders header and quick actions', async () => {
    const { document } = await open(`export default {
      header: { a: { label: 'A', run() {} }, b: { label: 'B', run() {} } },
      order: { header: ['b'] },
    }`)
    expect(document.actions.map((a) => a.label)).toEqual(['B', 'A'])
  })
})

describe('fields', () => {
  it('sets field properties, re-evaluated on a record change', async () => {
    const { document } = await open(`export default {
      fields: {
        lost_reason: { reqd: (page) => page.doc.status === 'Lost', label: 'Why' },
        industry: { filters: (page) => ({ territory: page.doc.territory }) },
        'products.qty': { read_only: true },
      },
    }`)
    expect(document.fieldPropertyOverrides.lost_reason).toEqual({
      reqd: false,
      label: 'Why',
    })
    expect(document.fieldPropertyOverrides['products.qty']).toEqual({
      read_only: true,
    })
    document.doc.status = 'Lost'
    document.doc.territory = 'India'
    await nextTick()
    expect(document.fieldPropertyOverrides.lost_reason.reqd).toBe(true)
    expect(document.fieldPropertyOverrides.industry.link_filters).toEqual({
      territory: 'India',
    })
  })

  it('runs onChange with the value and the old value', async () => {
    const record = await open(`
      const expected = (page) => { page.doc.expected_deal_value = page.doc.deal_value * page.doc.probability / 100 }
      export default { fields: { deal_value: { onChange: expected }, probability: { onChange: (page, value, old) => { page.state.last = [value, old]; expected(page) } } } }
    `)
    await record.triggerOnChange('probability', 50)
    expect(record.document.doc.expected_deal_value).toBe(50)
    await record.triggerOnChange('deal_value', 200)
    expect(record.document.doc.expected_deal_value).toBe(100)
  })

  it('runs child column changes and row adds and removes', async () => {
    const record = await open(`
      const total = (page) => { page.doc.total = page.rows('products').reduce((sum, r) => sum + r.amount, 0) }
      export default { fields: {
        'products.qty': { onChange(page, row) { row.amount = row.qty * row.rate; total(page) } },
        products: { onRowAdd(page, row) { row.qty = 1; row.amount = row.rate; total(page) }, onRowRemove: total },
      } }
    `)
    const { doc } = record.document
    await record.triggerOnChange('qty', 3, doc.products[0])
    expect([doc.products[0].amount, doc.total]).toEqual([15, 15])
    const row = {
      idx: 2,
      name: 'r2',
      doctype: 'GR Product',
      parentfield: 'products',
      rate: 7,
    }
    doc.products.push(row)
    await record.triggerOnRowAdd(doc.products[1])
    expect(doc.total).toBe(22)
    const removed = doc.products.splice(0, 1)
    await record.triggerOnRowRemove(new Set(['r1']), doc.products, removed)
    expect(doc.total).toBe(7)
  })

  it('runs a Button field onClick', async () => {
    call.mockResolvedValue({ probability: 80 })
    const record =
      await open(`export default { fields: { recalculate: { async onClick(page) {
      const { probability } = await page.call('eval_app.api.score_deal', { name: page.doc.name })
      page.doc.probability = probability
    } } } }`)
    await record.triggerButton('recalculate')
    expect(record.document.doc.probability).toBe(80)
  })
})

describe('record handlers', () => {
  it('runs onOpen once, keeping data in page.state that properties follow', async () => {
    call.mockResolvedValue(true)
    const { document } = await open(`export default {
      async onOpen(page) { page.state.canQuote = await page.call('eval_app.api.can_quote') },
      header: { quote: { label: 'Quote', hidden: (page) => !page.state.canQuote, run() {} } },
    }`)
    await vi.waitFor(() =>
      expect(document.actions.map((a) => a.label)).toEqual(['Quote']),
    )
    expect(call).toHaveBeenCalledTimes(1)
  })

  it('stops the save when beforeSave throws, marking the field', async () => {
    const record = await open(`export default { beforeSave(page) {
      if (page.doc.close_date < '2026-01-01') { page.tabs.activate('data'); throw page.fields.setError('close_date', 'Too early') }
    } }`)
    const { document } = record
    document.doc.close_date = '2025-01-01'
    // the save resolves 'saved' only when it reaches the server
    expect(await document.save.submit()).toBeUndefined()
    expect(document.fieldPropertyOverrides.close_date.error).toBe('Too early')
    expect(toast.error).toHaveBeenCalledWith('Too early')
    expect(router.replace).toHaveBeenCalledWith(
      expect.objectContaining({ hash: '#data' }),
    )
    document.doc.close_date = '2027-01-01'
    await nextTick()
    expect(document.fieldPropertyOverrides.close_date.error).toBeUndefined()
  })

  it('saves when beforeSave has a bug, with no toast, and lists the problem', async () => {
    const record = await open(
      `export default { beforeSave(page) { page.doc.missing.field } }`,
    )
    toast.error.mockClear()
    expect(await record.document.save.submit()).toBe('saved')
    expect(toast.error).not.toHaveBeenCalled()
    expect(problems()).toEqual([
      expect.objectContaining({ code: 'handler_failed', path: 'beforeSave' }),
    ])
  })

  it('still runs the next beforeSave after a bug, which can stop the save', async () => {
    const record = await open(
      `export default { beforeSave(page) { page.doc.missing.field } }`,
      `export default { beforeSave(page) { throw page.fields.setError('close_date', 'Too early') } }`,
    )
    expect(await record.document.save.submit()).toBeUndefined()
    expect(toast.error).toHaveBeenCalledWith('Too early')
    expect(codes()).toEqual(['handler_failed'])
  })

  it('saves when beforeSave passes, then runs afterSave', async () => {
    const record = await open(
      `export default { beforeSave() {}, afterSave(page) { page.state.saved = true; page.toast.success('Done') } }`,
    )
    expect(await record.document.save.submit()).toBe('saved')
    await record.triggerOnSave()
    expect(toast.success).toHaveBeenCalledWith('Done')
  })
})

describe('next to a class script', () => {
  it('keeps the class script items, and the class keeps working', async () => {
    const record = await open(
      (className) => `class ${className} {
        onRender() { this.header = [{ label: 'Old', onClick() {} }]; this.tabOrder = ['notes'] }
        status() { this.doc.probability = 99 }
      }`,
      `export default { header: { new_one: { label: 'New', run() {} } }, order: { tabs: ['deals'] } }`,
    )
    await vi.waitFor(() =>
      expect(record.document.actions.map((a) => a.label)).toEqual([
        'Old',
        'New',
      ]),
    )
    expect(record.document.tabOrder).toEqual(['deals', 'notes'])
    await record.triggerOnChange('status', 'Won')
    expect(record.document.doc.probability).toBe(99)
    // a class script that replaces a store later does not drop page script items
    record.document.actions = [{ label: 'Replaced' }]
    await nextTick()
    expect(record.document.actions.map((a) => a.label)).toEqual([
      'Replaced',
      'New',
    ])
  })

  it("still stops the save when a class script's onValidate has a bug", async () => {
    const record = await open(
      (className) =>
        `class ${className} { onValidate() { this.doc.missing.field } }`,
    )
    expect(await record.document.save.submit()).toBeUndefined()
    expect(console.error).toHaveBeenCalledWith(expect.any(TypeError))
  })

  it('never runs a page script as a class, and warns once for the class script only', async () => {
    const record = await open(
      (className) => `class ${className} {}`,
      `// class Foo {}\nexport default { header: { x: { label: 'class Foo', run() {} } } }`,
    )
    const names = record
      .getControllers()
      .map((c) => [c._className, Boolean(c._isPageScript)])
    expect(names).toEqual([
      [names[0][0], false],
      [names[0][0], true],
    ])
    const deprecations = console.warn.mock.calls.filter(([m]) =>
      String(m).includes('deprecated'),
    )
    expect(deprecations).toHaveLength(1)
  })
})

describe('runtime strictness on a record', () => {
  it('reports a script that does not compile, and still runs the others', async () => {
    const { document } = await open(
      `export default { header: { a: { label: 'A', run() {} } }`,
      `export default { header: { b: { label: 'B', run() {} } } }`,
    )
    expect(codes()).toEqual(['syntax'])
    expect(document.actions.map((a) => a.label)).toEqual(['B'])
  })

  it('skips a default export that is not an object, and still runs the others', async () => {
    const { document } = await open(
      `export default "x"`,
      `export default [1]`,
      `export default { header: { b: { label: 'B', run() {} } } }`,
    )
    expect(problems().map((p) => [p.code, p.path])).toEqual([
      ['wrong_shape', ''],
      ['wrong_shape', ''],
    ])
    expect(document.actions.map((a) => a.label)).toEqual(['B'])
  })

  it('reports a property function that returns a promise once, and applies the default', async () => {
    const record = await open(`export default {
      header: { a: { label: 'A', hidden: async (page) => page.state.on, run() {} }, b: { label: 'B', hidden: async () => { throw new Error('no') }, run() {} } },
      fields: { status: { onChange(page) { page.state.on = !page.state.on } } },
    }`)
    expect(record.document.actions.map((a) => a.label)).toEqual(['A', 'B'])
    await record.triggerOnChange('status', 'Won')
    await record.triggerOnChange('status', 'Lost')
    await nextTick()
    expect(problems().map((p) => [p.code, p.path])).toEqual([
      ['promise_in_value', 'header.a.hidden'],
      ['promise_in_value', 'header.b.hidden'],
    ])
    expect(problems()[0].message).toContain('page.state')
  })

  it('opens only web, mail and phone URLs', async () => {
    const openWindow = vi.spyOn(window, 'open').mockImplementation(() => null)
    const { document } = await open(`export default {
      header: { visit: { label: 'Visit', run: (page) => { page.openUrl('javascript:alert(1)'); page.openUrl(' JavaScript:alert(1)'); page.openUrl('data:text/html,x'); page.openUrl('/crm/deals'); page.openUrl('mailto:a@b.com'); page.openUrl('tel:123') } } },
    }`)
    await document.actions[0].onClick()
    expect(openWindow.mock.calls.map((c) => c[0])).toEqual([
      '/crm/deals',
      'mailto:a@b.com',
      'tel:123',
    ])
    expect(openWindow).toHaveBeenCalledWith('tel:123', '_blank', 'noopener')
    expect(codes()).toEqual(['wrong_type', 'wrong_type', 'wrong_type'])
  })

  it('reports a confirm or input dialog that fails', async () => {
    createDialog.mockImplementationOnce(() => {
      throw new Error('no dialog')
    })
    formDialog.mockRejectedValueOnce(new Error('bad input'))
    const { document } = await open(`export default {
      quickActions: { a: { label: 'A', confirm: 'Sure?', run: 'crm.api.a' }, b: { label: 'B', input: [{ fieldtype: 'Nope' }], run: 'crm.api.b' } },
    }`)
    await document.quickActions[0].run()
    await document.quickActions[1].run()
    expect(call).not.toHaveBeenCalled()
    expect(problems().map((p) => [p.code, p.path])).toEqual([
      ['handler_failed', 'quickActions.a.run'],
      ['handler_failed', 'quickActions.b.run'],
    ])
  })

  it('reports a property function that throws, and hides nothing else', async () => {
    const { document } = await open(`export default {
      header: { a: { label: 'A', hidden: (page) => page.doc.missing.length, run() {} }, b: { label: 'B', run() {} } },
    }`)
    expect(codes()).toEqual(['handler_failed'])
    expect(document.actions.map((a) => a.label)).toEqual(['A', 'B'])
  })

  it('collects every load problem of a wrong script', async () => {
    await open(`export default {
      heading: {},
      tabs: { email: { hidden: true } },
      fields: { status: { required: true }, lost_reasn: { reqd: true } },
      onOpen(page) { page.goto('x') },
    }`)
    expect(codes()).toEqual([
      'unknown_key',
      'unknown_item',
      'unknown_property',
      'unknown_field',
      'unknown_command',
    ])
    expect(problems()[0]).toMatchObject({ level: 'error', path: 'heading' })
  })

  // the API is GET only: a POST was a 403, and every section name unknown
  it("checks a section name against the doctype's Side Panel layout, with a GET", async () => {
    frappeRequest.mockResolvedValue([{ name: 'details_section' }])
    await open(
      `export default { panelSections: { details_section: { hidden: true }, nope: { hidden: true } } }`,
    )
    expect(frappeRequest).toHaveBeenCalledWith({
      url: '/api/method/crm.fcrm.doctype.crm_fields_layout.crm_fields_layout.get_sidepanel_sections',
      method: 'GET',
      params: { doctype: expect.any(String) },
    })
    expect(call).not.toHaveBeenCalled()
    expect(problems().map((p) => [p.code, p.path])).toEqual([
      ['unknown_item', 'panelSections.nope'],
    ])
  })

  it('re-evaluates a property when page.state changes', async () => {
    const record = await open(`export default {
      header: { a: { label: 'A', hidden: (page) => !page.state.on, run() {} } },
      fields: { status: { onChange(page) { page.state.on = true } } },
    }`)
    expect(record.document.actions ?? []).toEqual([])
    await record.triggerOnChange('status', 'Won')
    await nextTick()
    expect(record.document.actions.map((a) => a.label)).toEqual(['A'])
  })
})
