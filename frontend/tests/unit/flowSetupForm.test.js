import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createApp, h, nextTick, reactive } from 'vue'

const call = vi.fn()
const createLeadFields = vi.fn()
// the piece's resources by url; tests fill in data and error
const resources = {}

// renders its attributes, so tests read labels and disabled states off the DOM
const stub = (tag) => ({
  inheritAttrs: false,
  setup:
    (_, { attrs }) =>
    () =>
      h(tag, attrs),
})

vi.mock('frappe-ui', () => ({
  call: (...args) => call(...args),
  createResource: (options) => {
    const resource = reactive({
      data: null,
      error: null,
      fetch: vi.fn(() => Promise.resolve()),
    })
    resources[options.url] = resource
    return resource
  },
  toast: { error: vi.fn() },
  Button: stub('button'),
  Checkbox: stub('div'),
  LoadingIndicator: stub('div'),
  Select: stub('div'),
  TextInput: stub('div'),
  Tooltip: {
    setup:
      (_, { slots }) =>
      () =>
        slots.default?.(),
  },
}))
vi.mock('@/components/FlowSetup/leadFields', () => ({
  createLeadFields: (...args) => createLeadFields(...args),
}))

const {
  applyPrefill,
  createDraft,
  draftFromConfig,
  flowIntoLayout,
  getFreeRoute,
  getNewFields,
  getTypeLabel,
  guessType,
  isBlocked,
  moveRow,
  newField,
  parseDomains,
  toFormFields,
  toPreviewForm,
} = await import('@/components/FlowSetup/pieces/form/formDraft')
const { FormPublisher } = await import(
  '@/components/FlowSetup/pieces/form/formPublisher'
)
const { getFormLinks, getFormToOpen, rememberPublished, forgetPublished } =
  await import('@/components/FlowSetup/pieces/form/savedForm')
const { default: FormPiece } = await import(
  '@/components/FlowSetup/pieces/FormPiece.vue'
)
const { default: FormFieldRow } = await import(
  '@/components/FlowSetup/pieces/form/FormFieldRow.vue'
)

const CATALOG = [
  { fieldname: 'first_name', label: 'First Name', fieldtype: 'Data', reqd: 1 },
  { fieldname: 'last_name', label: 'Last Name', fieldtype: 'Data', reqd: 0 },
  {
    fieldname: 'email',
    label: 'Email',
    fieldtype: 'Data',
    options: 'Email',
    reqd: 0,
  },
  {
    fieldname: 'phone',
    label: 'Phone',
    fieldtype: 'Data',
    options: 'Phone',
    reqd: 0,
  },
  {
    fieldname: 'organization',
    label: 'Organization',
    fieldtype: 'Data',
    reqd: 0,
  },
  { fieldname: 'job_title', label: 'Job Title', fieldtype: 'Data', reqd: 0 },
  {
    fieldname: 'no_of_employees',
    label: 'No. of Employees',
    fieldtype: 'Select',
    reqd: 0,
  },
]

const shown = (rows) =>
  rows.filter((row) => row.on).map((row) => row.fieldname || row.label)

beforeEach(() => {
  call.mockReset()
  createLeadFields.mockReset()
})

describe('web form draft', () => {
  it('starts from the seed fields, with suggestions unticked', () => {
    const rows = createDraft(CATALOG)
    expect(shown(rows)).toEqual(['first_name', 'last_name', 'email', 'phone'])
    expect(rows.map((row) => row.fieldname)).toEqual([
      'first_name',
      'last_name',
      'email',
      'phone',
      'organization',
      'job_title',
    ])
    expect(rows[0]).toMatchObject({ locked: true, reqd: true })
    expect(rows[1].locked).toBe(false)
  })

  it('reads a saved form back, keeping its labels and order', () => {
    const rows = draftFromConfig(
      {
        fields: [
          { fieldname: 'section_break_seed1', fieldtype: 'Section Break' },
          { fieldname: 'email', label: 'Work email', fieldtype: 'Data' },
          {
            fieldname: 'first_name',
            label: 'Name',
            fieldtype: 'Data',
            reqd: 1,
          },
        ],
      },
      CATALOG,
    )
    expect(shown(rows)).toEqual(['email', 'first_name'])
    expect(rows[0]).toMatchObject({ label: 'Work email', on: true })
    expect(rows[1]).toMatchObject({ label: 'Name', locked: true })
    expect(rows.slice(2).map((row) => row.fieldname)).toEqual([
      'organization',
      'job_title',
    ])
  })

  it("applies Flow's fill: ticks matches, adds known fields, makes the rest", () => {
    const rows = applyPrefill(createDraft(CATALOG), CATALOG, [
      'organization',
      'No. of employees',
      'Your message',
    ])
    expect(shown(rows)).toEqual([
      'first_name',
      'last_name',
      'email',
      'phone',
      'organization',
      'no_of_employees',
      'Your message',
    ])
    expect(rows.at(-1)).toMatchObject({ isNew: true, type: 'long' })
  })

  it('guesses a new field type from its label', () => {
    expect(guessType('Work email')).toBe('email')
    expect(guessType('WhatsApp number')).toBe('phone')
    expect(guessType('Number of students')).toBe('number')
    expect(guessType('Preferred date')).toBe('date')
    expect(guessType('Company size')).toBe('number')
    expect(guessType('City')).toBe('text')
  })

  it('names field types in words', () => {
    const [first, , email] = createDraft(CATALOG)
    expect(getTypeLabel(first)).toBe('Text')
    expect(getTypeLabel(email)).toBe('Email')
    expect(getTypeLabel(newField('Budget', 'number'))).toBe('Number')
  })

  it('blocks publishing with no field on, or an empty label', () => {
    const rows = createDraft(CATALOG)
    expect(isBlocked(rows)).toBe(false)
    expect(isBlocked([...rows, newField('  ')])).toBe(true)
    expect(isBlocked(rows.map((row) => ({ ...row, on: false })))).toBe(true)
  })

  it('moves a row, and ignores a move off either end', () => {
    const rows = createDraft(CATALOG)
    expect(moveRow(rows, 0, 1).map((row) => row.key)[0]).toBe('last_name')
    expect(moveRow(rows, 0, -1)).toBe(rows)
  })

  it('lists only ticked new fields not made yet, as Custom Field values', () => {
    const made = { ...newField('Budget', 'number'), fieldname: 'budget' }
    const rows = [
      ...createDraft(CATALOG),
      newField('Work email', 'email'),
      { ...newField('Notes', 'long'), on: false },
      made,
    ]
    expect(getNewFields(rows)).toEqual([
      {
        key: rows[6].key,
        label: 'Work email',
        fieldtype: 'Data',
        options: 'Email',
      },
    ])
  })

  it('flows fields through a saved layout and drops trailing breaks', () => {
    const layout = [
      { fieldname: 's1', fieldtype: 'Section Break' },
      { fieldname: 'first_name' },
      { fieldname: 'c1', fieldtype: 'Column Break' },
      { fieldname: 'last_name' },
      { fieldname: 'c2', fieldtype: 'Column Break' },
      { fieldname: 'phone' },
    ]
    const fields = [{ fieldname: 'email' }, { fieldname: 'first_name' }]
    expect(flowIntoLayout(layout, fields).map((row) => row.fieldname)).toEqual([
      's1',
      'email',
      'c1',
      'first_name',
    ])
    expect(flowIntoLayout([], fields)).toEqual(fields)
  })

  it('makes save_form rows, keeping a saved row’s other settings', () => {
    const rows = draftFromConfig(
      {
        fields: [
          {
            fieldname: 'email',
            label: 'Email',
            fieldtype: 'Data',
            placeholder: 'you@company.com',
          },
        ],
      },
      CATALOG,
    )
    rows[0].label = ' Work email '
    expect(toFormFields(rows)).toEqual([
      {
        fieldname: 'email',
        label: 'Work email',
        fieldtype: 'Data',
        options: 'Email',
        placeholder: 'you@company.com',
        reqd: 0,
      },
    ])
  })

  it('gives the preview the ticked fields and the embed site', () => {
    const rows = [...createDraft(CATALOG), newField('Budget', 'number')]
    expect(toPreviewForm(' Contact us ', rows, 'acme.com')).toEqual({
      title: 'Contact us',
      fields: [
        { label: 'First Name', fieldtype: 'Data', reqd: true },
        { label: 'Last Name', fieldtype: 'Data', reqd: false },
        { label: 'Email', fieldtype: 'Data', reqd: false },
        { label: 'Phone', fieldtype: 'Data', reqd: false },
        { label: 'Budget', fieldtype: 'Int', reqd: false },
      ],
      site: 'acme.com',
    })
  })

  it('picks a free route from the title', () => {
    expect(getFreeRoute('Contact us', [])).toBe('contact-us')
    expect(getFreeRoute('Contact us', ['contact-us', 'contact-us-2'])).toBe(
      'contact-us-3',
    )
    expect(getFreeRoute('!!', [])).toBe('contact')
  })

  it('splits domains and finds the ones the server would drop', () => {
    expect(parseDomains('acme.com, https://www.acme.com *.acme.in')).toEqual({
      domains: ['acme.com', 'https://www.acme.com', '*.acme.in'],
      invalid: [],
    })
    expect(parseDomains('acme.com/contact').invalid).toEqual([
      'acme.com/contact',
    ])
  })
})

describe('web form publisher', () => {
  const saved = {
    name: 'contact-us',
    route: 'contact-us',
    public_url: 'https://acme.frappe.cloud/crm-form/contact-us',
    embed_code: '<iframe></iframe>',
  }

  function start() {
    call.mockImplementation((method) =>
      Promise.resolve(method.endsWith('save_form') ? saved : null),
    )
    return new FormPublisher({
      form: {
        document_type: 'CRM Lead',
        published: 0,
        allowed_embedding_domains: 'acme.com',
      },
    })
  }

  it('creates new fields, saves the form, then publishes it', async () => {
    const publisher = start()
    const budget = newField('Budget', 'number')
    const rows = [...createDraft(CATALOG), budget]
    createLeadFields.mockResolvedValue({ [budget.key]: 'custom_budget' })

    const result = await publisher.publish(rows, {
      title: 'Contact us',
      route: 'contact-us',
    })

    expect(createLeadFields).toHaveBeenCalledWith([
      { key: budget.key, label: 'Budget', fieldtype: 'Int', options: '' },
    ])
    expect(budget.fieldname).toBe('custom_budget')
    const [saveMethod, saveArgs] = call.mock.calls[0]
    expect(saveMethod).toBe('crm.api.settings.save_form')
    expect(saveArgs.name).toBe(null)
    expect(saveArgs.form).toMatchObject({
      title: 'Contact us',
      route: 'contact-us',
      published: 0,
      allowed_embedding_domains: 'acme.com',
    })
    expect(saveArgs.form.fields.map((row) => row.fieldname)).toEqual([
      'first_name',
      'last_name',
      'email',
      'phone',
      'custom_budget',
    ])
    expect(call.mock.calls[1]).toEqual([
      'crm.api.settings.set_published',
      { name: 'contact-us', published: true },
    ])
    expect(result).toMatchObject({ route: 'contact-us', created: 1 })
  })

  it('retries on the same form without making a field twice', async () => {
    const publisher = start()
    const budget = newField('Budget', 'number')
    const rows = [...createDraft(CATALOG), budget]
    createLeadFields.mockResolvedValue({ [budget.key]: 'custom_budget' })
    call.mockImplementation((method) =>
      method.endsWith('set_published')
        ? Promise.reject(new Error('Set a default value'))
        : Promise.resolve(saved),
    )
    await expect(
      publisher.publish(rows, { title: 'Contact us' }),
    ).rejects.toThrow()

    createLeadFields.mockResolvedValue({})
    call.mockImplementation(() => Promise.resolve(saved))
    await publisher.publish(rows, { title: 'Contact us' })
    expect(createLeadFields).toHaveBeenLastCalledWith([])
    expect(call.mock.calls.at(-2)[1].name).toBe('contact-us')
  })

  it('saves new domains once, as published, and skips unchanged ones', async () => {
    const publisher = start()
    createLeadFields.mockResolvedValue({})
    await publisher.publish(createDraft(CATALOG), { title: 'Contact us' })
    call.mockClear()

    expect(await publisher.saveDomains(' acme.com ')).toBe(false)
    expect(call).not.toHaveBeenCalled()

    expect(await publisher.saveDomains('acme.com, www.acme.com')).toBe(true)
    expect(call.mock.calls[0][1].form).toMatchObject({
      published: 1,
      allowed_embedding_domains: 'acme.com\nwww.acme.com',
    })
    expect(publisher.domains).toBe('acme.com\nwww.acme.com')
  })

  it('keeps the old domains when the save fails', async () => {
    const publisher = start()
    call.mockRejectedValue(new Error('offline'))
    await expect(publisher.saveDomains('other.com')).rejects.toThrow()
    expect(publisher.domains).toBe('acme.com')
  })
})

describe('web form saved before', () => {
  it('opens no saved form when setup has made none', () => {
    expect(getFormToOpen([])).toBe(null)
    expect(getFormToOpen(undefined)).toBe(null)
  })

  it('opens the newest form, and says whether it is live', () => {
    const forms = [
      {
        name: 'old-form',
        route: 'old-form',
        doc_type: 'CRM Lead',
        published: 1,
      },
      {
        name: 'contact-us',
        route: 'contact-us',
        doc_type: 'CRM Lead',
        published: 0,
      },
    ]
    expect(getFormToOpen(forms)).toEqual({
      name: 'contact-us',
      published: false,
    })
    expect(getFormToOpen(forms.slice(0, 1))).toEqual({
      name: 'old-form',
      published: true,
    })
  })

  it('opens the newest lead form, past a newer Deal form', () => {
    const forms = [
      {
        name: 'contact-us',
        route: 'contact-us',
        doc_type: 'CRM Lead',
        published: 1,
      },
      {
        name: 'deal-form',
        route: 'deal-form',
        doc_type: 'CRM Deal',
        published: 1,
      },
    ]
    expect(getFormToOpen(forms)).toEqual({
      name: 'contact-us',
      published: true,
    })
    expect(getFormToOpen(forms.slice(1))).toBe(null)
  })

  it("builds the link and snippet as the server's get_embed_code does", () => {
    expect(
      getFormLinks('contact-us', 'Talk to "us"', 'https://acme.frappe.cloud'),
    ).toEqual({
      route: 'contact-us',
      public_url: 'https://acme.frappe.cloud/crm-form/contact-us',
      embed_code:
        '<iframe src="https://acme.frappe.cloud/crm-form/contact-us?embed=1" width="100%" height="640" style="border:0" title="Talk to &quot;us&quot;"></iframe>',
    })
    expect(getFormLinks('a', '', 'https://x.io').embed_code).toContain(
      'title="Web form"',
    )
  })
})

describe('web form piece', () => {
  const SAVED = {
    name: 'contact-us',
    document_type: 'CRM Lead',
    title: 'Contact us',
    route: 'contact-us',
    published: 0,
    fields: [{ fieldname: 'email', label: 'Work email', fieldtype: 'Data' }],
  }
  let app
  let root
  let setup

  function mountPiece({ status, change = false }) {
    setup = {
      status,
      state: reactive({ busy: false, open: { key: 'form', change } }),
      setupPreview: reactive({ brand: {}, form: {} }),
      skipPiece: vi.fn(),
      cancelChange: vi.fn(),
    }
    root = document.createElement('div')
    app = createApp(FormPiece)
    app.config.globalProperties.__ = __
    app.provide('flowSetup', setup)
    app.mount(root)
    resources['crm.api.settings.ui.get_form_fields'].data = CATALOG
    return nextTick()
  }

  const config = () => resources['crm.api.settings.get_form_config']
  const labels = () =>
    [...root.querySelectorAll('[aria-label="Label"]')].map((input) =>
      input.getAttribute('model-value'),
    )
  const button = (label) => root.querySelector(`button[label="${label}"]`)

  afterEach(() => app?.unmount())

  it('opens the form from the fresh status, not the cached one', async () => {
    const status = reactive({ data: { forms: [] }, fetched: false })
    await mountPiece({ status })
    expect(labels()).toEqual([])
    expect(root.textContent).toContain('Loading fields')
    expect(button('Undo edits')).toBeNull()

    status.data = {
      forms: [{ name: 'contact-us', doc_type: 'CRM Lead', published: 0 }],
    }
    status.fetched = true
    await nextTick()
    expect(config().fetch).toHaveBeenCalledWith({ name: 'contact-us' })
    expect(labels()).toEqual([])

    config().data = SAVED
    await nextTick()
    expect(labels()[0]).toBe('Work email')
    expect(button('Undo edits')).toBeNull()
  })

  it('on a Change, shows a failed form load with Try again, not a new form', async () => {
    const status = reactive({
      data: {
        forms: [{ name: 'contact-us', doc_type: 'CRM Lead', published: 1 }],
      },
      fetched: true,
    })
    await mountPiece({ status, change: true })
    config().error = new Error('offline')
    await nextTick()
    expect(labels()).toEqual([])
    expect(root.textContent).toContain("Couldn't load the form")

    button('Try again').click()
    expect(config().fetch).toHaveBeenCalledTimes(2)
    config().error = null
    config().data = SAVED
    await nextTick()
    expect(labels()[0]).toBe('Work email')
  })

  it('on a first run, starts a new draft when the form load fails', async () => {
    const status = reactive({
      data: {
        forms: [{ name: 'contact-us', doc_type: 'CRM Lead', published: 0 }],
      },
      fetched: true,
    })
    await mountPiece({ status })
    config().error = new Error('offline')
    await nextTick()
    expect(labels()).toEqual([
      'First Name',
      'Last Name',
      'Email',
      'Phone',
      'Organization',
      'Job Title',
    ])
  })

  it('puts the saved form back in the preview when the piece closes unpublished', async () => {
    const status = reactive({
      data: {
        forms: [{ name: 'contact-us', doc_type: 'CRM Lead', published: 1 }],
      },
      fetched: true,
    })
    await mountPiece({ status, change: true })
    config().data = SAVED
    await nextTick()
    setup.state.open = { ...setup.state.open, prefill: { title: 'Talk to us' } }
    await nextTick()
    expect(setup.setupPreview.form.title).toBe('Talk to us')

    app.unmount()
    app = null
    expect(setup.setupPreview.form.title).toBe('Contact us')
    expect(setup.setupPreview.form.fields.map((field) => field.label)).toEqual([
      'Work email',
    ])
  })

  describe('with a live form already on the site', () => {
    const LIVE = { ...SAVED, published: 1 }
    const status = () =>
      reactive({
        data: {
          forms: [{ name: 'contact-us', doc_type: 'CRM Lead', published: 1 }],
        },
        fetched: true,
      })

    afterEach(() => forgetPublished())

    it('opens the editor on a form made before setup, to update it', async () => {
      await mountPiece({ status: status() })
      config().data = LIVE
      await nextTick()
      expect(labels()[0]).toBe('Work email')
      expect(button('Update form')).not.toBeNull()
      expect(button('Get embed code')).toBeNull()
    })

    it('goes back to the embed stage when this run published it', async () => {
      rememberPublished('contact-us')
      await mountPiece({ status: status() })
      config().data = LIVE
      await nextTick()
      expect(button('Get embed code')).not.toBeNull()
      expect(labels()).toEqual([])
    })

    it('goes from the embed stage back to the fields, and back again', async () => {
      rememberPublished('contact-us')
      await mountPiece({ status: status() })
      config().data = LIVE
      await nextTick()
      button('Edit fields').click()
      await nextTick()
      expect(labels()[0]).toBe('Work email')
      expect(button('Update form')).not.toBeNull()
      expect(button('Skip the form')).toBeNull()

      button('Keep it as it was').click()
      await nextTick()
      expect(button('Get embed code')).not.toBeNull()
      expect(setup.cancelChange).not.toHaveBeenCalled()
    })

    it('says Publish form for a saved form that is not live', async () => {
      await mountPiece({
        status: reactive({
          data: {
            forms: [{ name: 'contact-us', doc_type: 'CRM Lead', published: 0 }],
          },
          fetched: true,
        }),
      })
      config().data = SAVED
      await nextTick()
      expect(button('Publish form')).not.toBeNull()
    })
  })

  it("locks a new field's type once the field is made", () => {
    const row = newField('Budget', 'number')
    const draw = (props) => {
      const host = document.createElement('div')
      const rowApp = createApp({ render: () => h(FormFieldRow, props) })
      rowApp.config.globalProperties.__ = __
      rowApp.mount(host)
      const disabled = host
        .querySelector('[aria-label="Field type"]')
        .getAttribute('disabled')
      rowApp.unmount()
      return disabled === 'true'
    }
    expect(draw({ row })).toBe(false)
    expect(draw({ row: { ...row, fieldname: 'custom_budget' } })).toBe(true)
  })
})
