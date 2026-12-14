// The page script action engine (pageScripts/actions.js): hooks of every
// layer, starting values, beforeRun stops, args, afterRun, `existing`, the
// default create, and the click that joins a CRM file's action with a site
// script's patch (items.js, merge.js).
const call = vi.hoisted(() => vi.fn())
const toast = vi.hoisted(() => ({ error: vi.fn(), success: vi.fn() }))
vi.mock('frappe-ui', () => ({ call, toast }))
// an action's form: the test plays the user, through `submitForm`
const openActionForm = vi.hoisted(() => vi.fn())
vi.mock('@/utils/actionForm', () => ({ openActionForm }))

const {
  getDefaultCreate,
  getDefaults,
  getExistingValues,
  hasRun,
  isStop,
  mergeAction,
  normalizeExisting,
  runAfterRun,
  submitAction,
} = await import('@/pageScripts/actions')
const { joinClicks, runPageAction, toAction, toHeaderItem } = await import(
  '@/pageScripts/items'
)
const { mergeCreate } = await import('@/pageScripts/merge')
const { getExistingTabs } = await import('@/utils/existingSections')
const { FieldError } = await import('@/pageScripts/host')

function makePage(extra = {}) {
  return {
    doctype: 'CRM Deal',
    doc: { name: 'CRM-DEAL-1' },
    call: vi.fn(async (method, args) => ({ method, args })),
    reload: vi.fn(),
    open: vi.fn(),
    dialog: { confirm: vi.fn(async () => true), form: vi.fn() },
    ...extra,
  }
}

const layer = (item, page = makePage(), report = vi.fn()) => ({
  item,
  page,
  report,
  path: 'header.convert',
})

beforeEach(() => {
  call.mockReset()
  toast.error.mockReset()
  openActionForm.mockReset()
})

describe('mergeAction', () => {
  it("runs each layer's hooks in order and replaces every other property", () => {
    const crm = layer({
      label: 'Convert',
      run: 'crm.convert',
      defaults: () => ({ a: 1 }),
    })
    const site = layer({
      label: 'Make deal',
      defaults: () => ({ b: 2 }),
      afterRun: () => {},
    })
    const action = mergeAction([crm, site])
    expect(action.label).toBe('Make deal')
    expect(action.run).toBe('crm.convert')
    expect(action.hooks.defaults.map((hook) => hook.page)).toEqual([
      crm.page,
      site.page,
    ])
    expect(action.hooks.afterRun).toHaveLength(1)
    // run's page and report are those of the layer that set run
    expect(action.page).toBe(crm.page)
  })

  it('has a run only when a layer sets one', () => {
    expect(hasRun([layer({ defaults: () => ({}) })])).toBe(false)
    expect(hasRun([layer({ run: () => {} })])).toBe(true)
  })
})

describe('getDefaults', () => {
  it('starts with where it was opened, then each layer adds in order', () => {
    const action = mergeAction([
      layer({
        defaults: (page, values) => ({
          probability: values.status === 'Negotiation' ? 60 : 20,
        }),
      }),
      layer({ defaults: () => ({ source: 'Walk In', probability: 70 }) }),
    ])
    expect(getDefaults(action, { status: 'Negotiation' })).toEqual({
      status: 'Negotiation',
      probability: 70,
      source: 'Walk In',
    })
  })

  it('reports a defaults that throws and keeps the others', () => {
    const report = vi.fn()
    const action = mergeAction([
      layer(
        {
          defaults: () => {
            throw new Error('boom')
          },
        },
        makePage(),
        report,
      ),
      layer({ defaults: () => ({ a: 1 }) }),
    ])
    expect(getDefaults(action)).toEqual({ a: 1 })
    expect(report).toHaveBeenCalledWith(
      expect.objectContaining({
        path: 'header.convert.defaults',
        code: 'handler_failed',
      }),
    )
  })
})

describe('submitAction', () => {
  it('sends a default whose field the layout lacks, with doctype and name', async () => {
    const page = makePage()
    const action = mergeAction([layer({ run: 'crm.make' }, page)])
    await submitAction(
      action,
      { source: 'Walk In' },
      { target: { callArgs: { name: 'CRM-DEAL-1' } } },
    )
    expect(page.call).toHaveBeenCalledWith('crm.make', {
      doctype: 'CRM Deal',
      name: 'CRM-DEAL-1',
      source: 'Walk In',
    })
  })

  it('stops at a beforeRun that throws, which marks the field through the form', async () => {
    const page = makePage()
    const setError = vi.fn(
      (fieldname, message) => new FieldError(fieldname, message),
    )
    const action = mergeAction([
      layer({ run: 'crm.make' }, page),
      layer({
        beforeRun(hookPage, values) {
          if (!values.next_step)
            throw hookPage.fields.setError('next_step', 'Add a next step')
        },
      }),
    ])
    const stopped = await submitAction(
      action,
      {},
      { fields: { setError } },
    ).catch((e) => e)
    expect(stopped).toBeInstanceOf(FieldError)
    expect(stopped.fieldname).toBe('next_step')
    expect(isStop(stopped)).toBe(true)
    expect(setError).toHaveBeenCalledWith('next_step', 'Add a next step')
    expect(page.call).not.toHaveBeenCalled()
  })

  it('reports a beforeRun with a bug and runs the action, as beforeSave does', async () => {
    const page = makePage()
    const report = vi.fn()
    const action = mergeAction([
      layer({ run: 'crm.make' }, page),
      layer(
        { beforeRun: (p, values) => values.nope.length },
        makePage(),
        report,
      ),
    ])
    await submitAction(action, {}, {})
    expect(page.call).toHaveBeenCalled()
    expect(report).toHaveBeenCalledWith(
      expect.objectContaining({ path: 'header.convert.beforeRun' }),
    )
  })

  it('calls the path with args when given, and a function with the target first', async () => {
    const page = makePage()
    const action = mergeAction([
      layer(
        {
          run: 'crm.convert_to_deal',
          args: (p, { organization, ...deal }) => ({
            lead: p.doc.name,
            deal,
            existing_organization: organization,
          }),
        },
        page,
      ),
    ])
    await submitAction(action, { organization: 'Acme', deal_value: 5 }, {})
    expect(page.call).toHaveBeenCalledWith('crm.convert_to_deal', {
      lead: 'CRM-DEAL-1',
      deal: { deal_value: 5 },
      existing_organization: 'Acme',
    })
    const run = vi.fn(() => 'done')
    const rowAction = mergeAction([layer({ run }, page)])
    const row = { name: 'R1' }
    expect(
      await submitAction(rowAction, { a: 1 }, { target: { args: [row] } }),
    ).toBe('done')
    expect(run).toHaveBeenCalledWith(page, row, { a: 1 })
  })
})

describe('runAfterRun', () => {
  it("runs each layer's afterRun with the result; a throw is reported", async () => {
    const seen = []
    const report = vi.fn()
    const action = mergeAction([
      layer({ run: 'x', afterRun: (p, result) => seen.push(['crm', result]) }),
      layer(
        {
          afterRun: () => {
            throw new Error('late')
          },
        },
        makePage(),
        report,
      ),
      layer({ afterRun: (p, result) => seen.push(['site', result]) }),
    ])
    await runAfterRun(action, 'DEAL-9')
    expect(seen).toEqual([
      ['crm', 'DEAL-9'],
      ['site', 'DEAL-9'],
    ])
    expect(report).toHaveBeenCalledWith(
      expect.objectContaining({ path: 'header.convert.afterRun' }),
    )
  })
})

describe('existing', () => {
  const meta = {
    fields: [
      {
        fieldname: 'organization',
        fieldtype: 'Link',
        options: 'CRM Organization',
        label: 'Organization',
      },
    ],
  }
  const tabs = [
    {
      name: 't',
      sections: [
        {
          name: 'org_details',
          label: 'Organization',
          columns: [
            {
              name: 'c1',
              fields: [
                { fieldname: 'organization_name' },
                { fieldname: 'website' },
              ],
            },
          ],
        },
        {
          name: 'deal',
          label: 'Deal',
          columns: [{ name: 'c2', fields: [{ fieldname: 'deal_value' }] }],
        },
      ],
    },
  ]

  it('takes an object (a section to swap) or a list (no swap)', () => {
    expect(normalizeExisting({ organization: 'Organization' })).toEqual({
      organization: 'Organization',
    })
    expect(normalizeExisting(['organization', 'contact'])).toEqual({
      organization: null,
      contact: null,
    })
    expect(normalizeExisting(undefined)).toEqual({})
  })

  it('swaps the named section for the Link field once picked', () => {
    const existing = { organization: 'Organization' }
    expect(
      getExistingTabs(tabs, existing, { organization: false }, meta),
    ).toEqual(tabs)
    const [section] = getExistingTabs(
      tabs,
      existing,
      { organization: true },
      meta,
    )[0].sections
    expect(section.label).toBe('Organization')
    expect(section.columns[0].fields).toEqual([
      expect.objectContaining({
        fieldname: 'organization',
        fieldtype: 'Link',
        options: 'CRM Organization',
        reqd: 1,
      }),
    ])
  })

  it('adds the picked Link field in a section of its own with the list form', () => {
    const picked = getExistingTabs(
      tabs,
      { organization: null },
      { organization: true },
      meta,
    )
    const [first, ...rest] = picked[0].sections
    expect(first.columns[0].fields[0].fieldname).toBe('organization')
    expect(rest).toEqual(tabs[0].sections)
  })

  it("shows a picked Link field whose layout section is hidden, as Deal's contact_section", () => {
    const hidden = [
      {
        name: 't',
        sections: [
          {
            name: 'contact_section',
            hidden: true,
            columns: [{ name: 'c', fields: [{ fieldname: 'contact' }] }],
          },
          {
            name: 'contact_details',
            label: 'Contact',
            hidden: true,
            columns: [{ name: 'd', fields: [{ fieldname: 'first_name' }] }],
          },
        ],
      },
    ]
    const contactMeta = {
      fields: [{ fieldname: 'contact', fieldtype: 'Link', options: 'Contact' }],
    }
    const listForm = getExistingTabs(
      hidden,
      { contact: null },
      { contact: true },
      contactMeta,
    )
    expect(listForm[0].sections[0].hidden).toBe(false)
    expect(
      getExistingTabs(
        hidden,
        { contact: null },
        { contact: false },
        contactMeta,
      )[0].sections[0].hidden,
    ).toBe(true)
    const objectForm = getExistingTabs(
      hidden,
      { contact: 'Contact' },
      { contact: true },
      contactMeta,
    )
    // the layout has the Link field: its own section shows, the named one hides
    expect(objectForm[0].sections[0].hidden).toBe(false)
    expect(objectForm[0].sections[0].columns[0].fields[0]).toMatchObject({
      fieldname: 'contact',
      reqd: 1,
      hidden: 0,
    })
    expect(objectForm[0].sections[1].hidden).toBe(true)
  })

  it('sends the Link field or the swapped section, not both', () => {
    const values = {
      organization: 'Acme',
      organization_name: 'New Co',
      website: 'n.co',
      deal_value: 3,
    }
    const sections = { Organization: ['organization_name', 'website'] }
    const existing = { organization: 'Organization' }
    expect(
      getExistingValues(values, existing, { organization: true }, sections),
    ).toEqual({ organization: 'Acme', deal_value: 3 })
    expect(
      getExistingValues(values, existing, { organization: false }, sections),
    ).toEqual({
      organization_name: 'New Co',
      website: 'n.co',
      deal_value: 3,
    })
  })
})

describe('the default create', () => {
  it('draws Quick Entry, inserts, then calls back with the record', async () => {
    const afterInsert = vi.fn()
    const page = makePage()
    page.call.mockResolvedValue({ name: 'ORG-1' })
    const action = mergeAction([
      {
        item: getDefaultCreate('CRM Organization', afterInsert),
        page,
        report: vi.fn(),
        path: 'create',
      },
    ])
    openActionForm.mockImplementation(async ({ form, values, submit }) => {
      expect(form).toEqual({
        doctype: 'CRM Organization',
        layout: 'Quick Entry',
      })
      return {
        result: await submit({ ...values, organization_name: 'Acme' }, {}),
      }
    })
    await runPageAction(action, {
      values: { territory: 'India' },
      reload: false,
    })
    expect(page.call).toHaveBeenCalledWith('frappe.client.insert', {
      doc: {
        doctype: 'CRM Organization',
        territory: 'India',
        organization_name: 'Acme',
      },
    })
    expect(afterInsert).toHaveBeenCalledWith({ name: 'ORG-1' })
    expect(page.reload).not.toHaveBeenCalled()
  })

  it('runs nothing more when the form is closed', async () => {
    const afterInsert = vi.fn()
    const page = makePage()
    openActionForm.mockResolvedValue(null)
    const action = mergeAction([
      {
        item: getDefaultCreate('X', afterInsert),
        page,
        report: vi.fn(),
        path: 'create',
      },
    ])
    await runPageAction(action)
    expect(page.call).not.toHaveBeenCalled()
    expect(afterInsert).not.toHaveBeenCalled()
  })
})

describe('a CRM action patched by a site script', () => {
  const target = () => ({ callArgs: { name: 'CRM-LEAD-1' } })

  function headerItems() {
    const crmPage = makePage()
    const sitePage = makePage()
    const order = []
    const crm = toHeaderItem(
      {
        name: 'convert',
        label: 'Convert',
        form: { doctype: 'CRM Deal', layout: 'Required Fields' },
        run: 'crm.convert',
        afterRun: () => order.push('crm afterRun'),
      },
      (item, path) =>
        toAction(item, path, { page: crmPage, report: vi.fn() }, target),
    )
    const site = toHeaderItem(
      {
        name: 'convert',
        defaults: () => ({ deal_owner: 'asha@example.com' }),
        beforeRun: () => order.push('site beforeRun'),
        afterRun: () => order.push('site afterRun'),
      },
      (item, path) =>
        toAction(item, path, { page: sitePage, report: vi.fn() }, target),
    )
    return { crm, site, crmPage, order }
  }

  it('opens the form with both layers, then runs every hook in order', async () => {
    const { crm, site, crmPage, order } = headerItems()
    crmPage.call.mockImplementation(async () => (order.push('run'), 'DEAL-1'))
    openActionForm.mockImplementation(async ({ form, values, submit }) => {
      expect(form.layout).toBe('Required Fields')
      expect(values).toEqual({ deal_owner: 'asha@example.com' })
      return { result: await submit(values, {}) }
    })
    await joinClicks(crm.onClick, site.onClick)()
    expect(order).toEqual([
      'site beforeRun',
      'run',
      'crm afterRun',
      'site afterRun',
    ])
    expect(crmPage.call).toHaveBeenCalledWith('crm.convert', {
      doctype: 'CRM Deal',
      name: 'CRM-LEAD-1',
      deal_owner: 'asha@example.com',
    })
  })

  it("does nothing from a site script's hooks alone", async () => {
    const { site } = headerItems()
    await site.onClick()
    expect(openActionForm).not.toHaveBeenCalled()
  })

  it('shows a stop without a form as a toast', async () => {
    const page = makePage()
    const click = toAction(
      {
        label: 'Lose',
        run: 'crm.lose',
        beforeRun: () => {
          throw new Error('Add a reason')
        },
      },
      'header.lose.run',
      { page, report: vi.fn() },
      () => ({}),
    )
    await click()
    expect(toast.error).toHaveBeenCalledWith('Add a reason')
    expect(page.call).not.toHaveBeenCalled()
  })
})

describe('mergeCreate', () => {
  const action = (item) => ({ actionLayers: [{ item }] })

  it("joins a site script's hooks with CRM's create action", () => {
    const crm = action({
      form: { doctype: 'CRM Deal' },
      run: 'crm.create_deal',
    })
    const site = action({ defaults: () => ({}) })
    expect(mergeCreate([crm, site]).actionLayers).toHaveLength(2)
  })

  it('keeps a function, which replaces the whole action', () => {
    const fn = () => {}
    expect(mergeCreate([fn, action({ defaults: () => ({}) })])).toBe(fn)
  })

  it('lets a later full action or component replace an earlier one', () => {
    const component = { component: {} }
    expect(mergeCreate([action({ run: 'a' }), component])).toBe(component)
    const full = action({ form: {}, run: 'b' })
    expect(mergeCreate([component, full])).toBe(full)
  })

  it("adds a site script's hooks to a component's create, for its defaults", () => {
    const merged = mergeCreate([
      { component: {} },
      action({ defaults: () => ({}) }),
    ])
    expect(merged.component).toBeDefined()
    expect(merged.actionLayers).toHaveLength(1)
  })
})

describe('the checker on actions', async () => {
  const { default: schemaJson } = await import(
    '../../../crm/page_scripts/schema.json'
  )
  const { PageSchema } = await import('@/pageScripts/core/schema')
  const { validateDefinition } = await import('@/pageScripts/core/validate')
  const schema = new PageSchema(schemaJson, { page: 'generic' })

  function check(definition, added = { header: ['convert'] }) {
    const problems = []
    validateDefinition(definition, schema, {
      report: (p) => problems.push(p),
      doctype: 'CRM Lead',
      knownNames: { fields: ['status'], added },
    })
    return problems
  }

  it('takes form, defaults, beforeRun, args and afterRun on a new action', () => {
    const problems = check({
      header: {
        make_quote: {
          label: 'Make quote',
          form: {
            doctype: 'CRM Deal',
            layout: 'Quick Entry',
            title: 'Quote',
            submitLabel: 'Make',
            existing: ['organization'],
          },
          defaults: () => ({}),
          beforeRun: () => {},
          args: () => ({}),
          run: 'crm.make_quote',
          afterRun: () => {},
        },
      },
    })
    expect(problems).toEqual([])
  })

  it("lets a site set hooks on CRM's action, not run, args or form", () => {
    const ok = check({
      header: {
        convert: {
          label: 'Make deal',
          defaults: () => ({}),
          beforeRun: () => {},
          afterRun: () => {},
        },
      },
    })
    expect(ok).toEqual([])
    const problems = check({
      header: {
        convert: {
          run: 'x.y',
          args: () => ({}),
          form: { doctype: 'CRM Deal' },
        },
      },
    })
    expect(problems.map((p) => [p.path, p.code, p.level])).toEqual([
      ['header.convert.run', 'not_patchable', 'error'],
      ['header.convert.args', 'not_patchable', 'error'],
      ['header.convert.form', 'not_patchable', 'error'],
    ])
  })

  it('lets a site script replace an action that an earlier site script added', () => {
    const problems = []
    validateDefinition({ header: { convert: { run: 'x.y' } } }, schema, {
      report: (p) => problems.push(p),
      doctype: 'CRM Lead',
      knownNames: { fields: [] },
      addedNames: { header: ['convert'] },
    })
    expect(problems).toEqual([])
  })
})

describe('dialogSize', async () => {
  const { default: schemaJson } = await import(
    '../../../crm/page_scripts/schema.json'
  )
  const { PageSchema } = await import('@/pageScripts/core/schema')
  const { validateDefinition } = await import('@/pageScripts/core/validate')
  const schema = new PageSchema(schemaJson, { page: 'generic' })
  const check = (definition) => {
    const problems = []
    validateDefinition(definition, schema, {
      report: (p) => problems.push(p),
      doctype: 'CRM Lead',
      knownNames: { fields: [], added: { header: ['convert'] } },
    })
    return problems.map((p) => [p.path, p.code])
  }

  it('opens the form at the action’s size, xl when it sets none', async () => {
    openActionForm.mockResolvedValue(null)
    const page = makePage()
    await runPageAction(
      mergeAction([
        layer(
          { form: { doctype: 'CRM Deal' }, run: 'a.b', dialogSize: '3xl' },
          page,
        ),
      ]),
    )
    expect(openActionForm).toHaveBeenLastCalledWith(
      expect.objectContaining({ size: '3xl' }),
    )
    await runPageAction(
      mergeAction([layer({ form: { doctype: 'CRM Deal' }, run: 'a.b' }, page)]),
    )
    expect(openActionForm.mock.lastCall[0].size).toBeUndefined()
  })

  it('opens the input dialog at the action’s size', async () => {
    const page = makePage()
    page.dialog.form.mockResolvedValue(null)
    await runPageAction(
      mergeAction([
        layer(
          { input: [{ fieldname: 'note' }], run: 'a.b', dialogSize: 'lg' },
          page,
        ),
      ]),
    )
    expect(page.dialog.form).toHaveBeenCalledWith(
      expect.objectContaining({ size: 'lg' }),
    )
  })

  it("takes a site script's size on CRM's action, the last layer's winning", async () => {
    const crmPage = makePage()
    const items = [
      {
        name: 'convert',
        label: 'Convert',
        form: { doctype: 'CRM Deal' },
        run: 'crm.convert',
        dialogSize: 'xl',
      },
      { name: 'convert', dialogSize: '5xl' },
    ].map((item) =>
      toHeaderItem(item, (action, path) =>
        toAction(action, path, { page: crmPage, report: vi.fn() }, () => ({})),
      ),
    )
    openActionForm.mockResolvedValue(null)
    // a size alone patches the click, as a hook does
    expect(items[1].onClick).toBeTypeOf('function')
    await joinClicks(items[0].onClick, items[1].onClick)()
    expect(openActionForm.mock.lastCall[0].size).toBe('5xl')
  })

  it('takes a frappe-ui Dialog size, on a new action and on CRM’s', () => {
    expect(check({ header: { convert: { dialogSize: '3xl' } } })).toEqual([])
    expect(
      check({
        header: { quote: { label: 'Quote', run: 'a.b', dialogSize: 'huge' } },
      }),
    ).toEqual([['header.quote.dialogSize', 'unknown_option']])
    expect(
      check({
        header: {
          quote: { label: 'Quote', run: 'a.b', dialogSize: () => 'xl' },
        },
      }),
    ).toEqual([['header.quote.dialogSize', 'wrong_type']])
  })
})
