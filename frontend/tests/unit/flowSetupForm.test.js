import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createApp, h, nextTick, reactive } from 'vue'

const call = vi.fn()
const upload = vi.fn()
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
  FileUploadHandler: class {
    upload(...args) {
      return upload(...args)
    }
  },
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
  ItemListRow: {
    inheritAttrs: false,
    setup:
      (_, { attrs, slots }) =>
      () =>
        h('div', attrs, slots.default?.()),
  },
  Skeleton: stub('div'),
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
// the editor dialog, as the piece drives it: its props and its emit
const editor = vi.hoisted(() => ({ props: null, emit: null }))
vi.mock('@/components/FormEditor/FormEditorDialog.vue', () => ({
  default: {
    props: [
      'open',
      'draft',
      'catalog',
      'maxColumns',
      'fieldNoun',
      'lockedHint',
    ],
    emits: ['update:open', 'update:draft'],
    setup(props, { emit }) {
      editor.props = props
      editor.emit = emit
      return () => null
    },
  },
}))
vi.mock('@/components/FlowSetup/leadFields', () => ({
  createLeadFields: (...args) => createLeadFields(...args),
}))

const {
  applyPrefill,
  createDraft,
  draftFromConfig,
  draftFromCopy,
  getChanges,
  getFreeRoute,
  getNewFields,
  getTypeLabel,
  getTypeOptions,
  guessType,
  isBlocked,
  newField,
  parseDomains,
  toFormFields,
  toPreviewForm,
} = await import('@/components/FlowSetup/pieces/form/formDraft')
const { addToForm, getOffRows, getShownRows, removeFromForm } = await import(
  '@/components/FormEditor/formModel'
)
const { setColumns } = await import('@/components/FormEditor/formLayout')
const { getCopiedLine, getCopyFailLine, getCopyPrefill } = await import(
  '@/components/FlowSetup/pieces/form/formCopy'
)
const { getPastedImage, getShotProblem } = await import(
  '@/components/FlowSetup/pieces/form/formShot'
)
const { FormPublisher } = await import(
  '@/components/FlowSetup/pieces/form/formPublisher'
)
const {
  forgetLinkLater,
  forgetPublished,
  getFormLinks,
  getFormToOpen,
  isLinkLater,
  rememberPublished,
} = await import('@/components/FlowSetup/pieces/form/savedForm')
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

const shown = (draft) =>
  getShownRows(draft).map((row) => row.fieldname || row.label)
const keysOf = (draft) =>
  draft.sections.map((section) => section.columns.map((column) => column.keys))
const HIDDEN_SEED = [
  {
    fieldname: 'status',
    label: 'Status',
    fieldtype: 'Link',
    options: 'CRM Lead Status',
    default: 'New',
  },
]
// a saved form with two sections, the first in two columns
const TWO_SECTIONS = {
  title: 'Talk to us',
  description: 'We reply in a day.',
  submit_button_label: 'Send',
  hidden_fields: HIDDEN_SEED,
  fields: [
    {
      fieldname: 'section_break_a1',
      fieldtype: 'Section Break',
      label: 'You',
    },
    { fieldname: 'first_name', label: 'Name', fieldtype: 'Data', reqd: 1 },
    { fieldname: 'column_break_b2', fieldtype: 'Column Break', label: '' },
    {
      fieldname: 'email',
      label: 'Work email',
      fieldtype: 'Data',
      options: 'Email',
      reqd: 0,
      placeholder: 'you@company.com',
      field_description: 'We never share it',
    },
    {
      fieldname: 'section_break_c3',
      fieldtype: 'Section Break',
      label: 'Company',
    },
    {
      fieldname: 'organization',
      label: 'Organization',
      fieldtype: 'Data',
      options: '',
      reqd: 0,
    },
  ],
}

beforeEach(() => {
  call.mockReset()
  createLeadFields.mockReset()
})

describe('web form draft', () => {
  it('starts as one untitled section of the seed fields, suggestions off the form', () => {
    const draft = createDraft(CATALOG, HIDDEN_SEED)
    expect(draft.sections).toHaveLength(1)
    expect(draft.sections[0]).toMatchObject({ label: '', marker: null })
    expect(keysOf(draft)).toEqual([
      [['first_name', 'last_name', 'email', 'phone']],
    ])
    expect(getOffRows(draft).map((row) => row.fieldname)).toEqual([
      'organization',
      'job_title',
    ])
    expect(draft).toMatchObject({
      title: 'Contact us',
      submitLabel: 'Submit',
      description: '',
      hidden: [{ fieldname: 'status', default: 'New' }],
    })
    expect(draft.rows[0]).toMatchObject({ locked: true, reqd: true })
    expect(draft.rows[1].locked).toBe(false)
  })

  it('reads a saved form back: sections, columns, markers, settings and hidden values', () => {
    const draft = draftFromConfig(TWO_SECTIONS, CATALOG)
    expect(keysOf(draft)).toEqual([
      [['first_name'], ['email']],
      [['organization']],
    ])
    expect(draft.sections.map((section) => section.label)).toEqual([
      'You',
      'Company',
    ])
    expect(draft.sections[0].marker.fieldname).toBe('section_break_a1')
    expect(draft.sections[0].columns[1].marker.fieldname).toBe(
      'column_break_b2',
    )
    const email = draft.rows.find((row) => row.key === 'email')
    expect(email).toMatchObject({
      label: 'Work email',
      description: 'We never share it',
    })
    expect(email.saved.placeholder).toBe('you@company.com')
    expect(draft).toMatchObject({
      title: 'Talk to us',
      description: 'We reply in a day.',
      submitLabel: 'Send',
      hidden: [{ fieldname: 'status', default: 'New' }],
    })
    expect(getOffRows(draft).map((row) => row.fieldname)).toEqual(['job_title'])
  })

  it('writes a saved two-section, two-column form back unchanged', () => {
    const rows = toFormFields(draftFromConfig(TWO_SECTIONS, CATALOG))
    expect(rows.map((row) => row.fieldname)).toEqual(
      TWO_SECTIONS.fields.map((row) => row.fieldname),
    )
    expect(rows[0]).toMatchObject({ fieldtype: 'Section Break', label: 'You' })
    expect(rows[3]).toMatchObject({
      label: 'Work email',
      placeholder: 'you@company.com',
      field_description: 'We never share it',
    })
  })

  describe('copied from a page', () => {
    const COPY = {
      url: 'https://www.fashionrazor.com/contact/',
      title: 'Talk to our studio',
      sections: [
        { label: '', columns: 2 },
        { label: 'Your project', columns: 1 },
      ],
      fields: [
        {
          label: 'Your name',
          type: 'text',
          required: true,
          lead_field: 'first_name',
          section: 0,
          column: 1,
        },
        {
          label: 'Work email',
          type: 'email',
          required: true,
          lead_field: 'email',
          section: 0,
          column: 2,
        },
        {
          label: 'Budget',
          type: 'select',
          required: false,
          lead_field: '',
          section: 1,
          column: 1,
        },
        {
          label: 'Start date',
          type: 'date',
          required: false,
          lead_field: '',
          section: 1,
          column: 1,
        },
        {
          label: 'Message',
          type: 'long',
          required: true,
          lead_field: '',
          section: 1,
          column: 1,
        },
      ],
      more_fields: 0,
    }

    it('keeps the sections, columns and visitor labels, with Lead fields matched', () => {
      const draft = draftFromCopy(COPY, CATALOG, HIDDEN_SEED)
      expect(draft.title).toBe('Talk to our studio')
      expect(keysOf(draft)[0]).toEqual([['first_name'], ['email']])
      expect(draft.sections.map((section) => section.label)).toEqual([
        '',
        'Your project',
      ])
      const rows = getShownRows(draft)
      expect(rows.map((row) => row.label)).toEqual([
        'Your name',
        'Work email',
        'Budget',
        'Start date',
        'Message',
      ])
      expect(rows[1]).toMatchObject({
        fieldname: 'email',
        isNew: false,
        reqd: true,
      })
      expect(draft.hidden).toEqual([
        expect.objectContaining({ fieldname: 'status' }),
      ])
    })

    it('makes the rest new fields, ticked on, a choice as text', () => {
      const draft = draftFromCopy(COPY, CATALOG)
      expect(
        getNewFields(draft).map((field) => [field.label, field.fieldtype]),
      ).toEqual([
        ['Budget', 'Data'],
        ['Start date', 'Date'],
        ['Message', 'Small Text'],
      ])
      expect(getShownRows(draft).at(-1).reqd).toBe(true)
      expect(getOffRows(draft).map((row) => row.fieldname)).toEqual([
        'organization',
        'job_title',
      ])
    })

    it('puts a field every lead needs on top when the page lacks it', () => {
      const copy = { ...COPY, fields: COPY.fields.slice(1) }
      const draft = draftFromCopy(copy, CATALOG)
      expect(shown(draft)[0]).toBe('first_name')
      expect(getShownRows(draft)[0].locked).toBe(true)
    })

    it('drops sections left empty, and keeps one', () => {
      const copy = { ...COPY, fields: COPY.fields.slice(0, 2) }
      expect(draftFromCopy(copy, CATALOG).sections).toHaveLength(1)
      const empty = draftFromCopy(
        { ...COPY, sections: [], fields: [] },
        CATALOG,
      )
      expect(empty.sections).toHaveLength(1)
      expect(empty.title).toBe('Talk to our studio')
    })

    it('writes the copied layout back as save_form rows', () => {
      const rows = toFormFields(draftFromCopy(COPY, CATALOG))
      expect(rows.map((row) => row.fieldtype)).toEqual([
        'Data',
        'Column Break',
        'Data',
        'Section Break',
        'Data',
        'Date',
        'Small Text',
      ])
      expect(rows[3].label).toBe('Your project')
    })

    it('copies choice fields as dropdowns of their choices; one tick box stays a checkbox', () => {
      const choice = (label, type, options) => ({
        label,
        type,
        options,
        required: false,
        lead_field: '',
        section: 0,
        column: 1,
      })
      const copy = {
        ...COPY,
        sections: [{ label: '', columns: 1 }],
        fields: [
          choice('Budget', 'select', ['Under $5k', '$5k or more']),
          choice('Designation', 'select', []),
          choice('Apps you need', 'checkbox', ['CRM', 'Helpdesk']),
          choice('Call me back', 'checkbox', []),
        ],
      }
      const draft = draftFromCopy(copy, CATALOG)
      const rows = getShownRows(draft).filter((row) => row.isNew)
      expect(rows.map((row) => [row.label, getTypeLabel(row)])).toEqual([
        ['Budget', 'Dropdown'],
        ['Designation', 'Text'],
        ['Apps you need', 'Dropdown'],
        ['Call me back', 'Checkbox'],
      ])
      expect(
        getNewFields(draft).map(({ fieldtype, options }) => [
          fieldtype,
          options,
        ]),
      ).toEqual([
        ['Select', 'Under $5k\n$5k or more'],
        ['Data', ''],
        ['Select', 'CRM\nHelpdesk'],
        ['Check', ''],
      ])
      expect(getTypeOptions(rows[0]).map((type) => type.label)).toContain(
        'Dropdown',
      )
      expect(getTypeOptions(rows[0]).map((type) => type.label)).not.toContain(
        'Checkbox',
      )
      expect(getTypeOptions().map((type) => type.label)).not.toContain(
        'Dropdown',
      )
      // switched to text, a dropdown's choices stay off the new field
      expect(
        getNewFields({ ...draft, rows: [{ ...rows[0], type: 'text' }] })[0]
          ?.options ?? '',
      ).toBe('')
    })

    it('says what it copied, Lead fields and new ones', () => {
      const line = getCopiedLine(COPY, draftFromCopy(COPY, CATALOG))
      expect(line).toBe(
        'I copied 5 fields from fashionrazor.com/contact, in 2 sections. Your name and Work email are Lead fields. Budget, Start date, and Message are new fields, made when you publish. Check it in the editor.',
      )
    })

    it('names the form tool of a script-drawn form', () => {
      const line = getCopyFailLine({
        url: 'https://acme.com/contact',
        reason: 'script_form',
        provider: 'HubSpot',
      })
      expect(line).toContain('acme.com/contact comes from HubSpot')
      expect(getCopyFailLine({ url: 'acme.com', reason: 'no_form' })).toContain(
        "couldn't find a form",
      )
      expect(
        getCopyFailLine({ url: 'acme.com', reason: 'unreachable' }),
      ).toContain("couldn't open acme.com")
    })

    it('offers a screenshot when a page form cannot be read', () => {
      for (const reason of ['script_form', 'framed_form', 'no_form']) {
        const line = getCopyFailLine({
          url: 'https://frappe.io/contact-us',
          reason,
          provider: 'a Frappe Web Form',
        })
        expect(line).toContain('frappe.io/contact-us')
        expect(line).toContain('Drop a screenshot of the form')
      }
      expect(getCopyFailLine({ url: 'acme.com', reason: 'no_form' })).toContain(
        'a Frappe Web Form',
      )
    })

    it('says what went wrong with a screenshot, with a fresh form the way out', () => {
      const lines = ['not_a_form', 'unreadable', 'no_model'].map((reason) =>
        getCopyFailLine({ url: '', reason }),
      )
      expect(lines[0]).toContain("couldn't see a form in that screenshot")
      expect(lines[1]).toContain("couldn't read that image")
      expect(lines[2]).toContain("setup's AI model")
      for (const line of lines) expect(line).toContain('fresh form')
    })

    it('drafts a screenshot copy like a page copy, and says it came from the screenshot', () => {
      const shot = { ...COPY, url: '', title: '' }
      const draft = draftFromCopy(shot, CATALOG)
      const shape = (rows) =>
        rows.map(({ fieldtype, label, reqd }) => [fieldtype, label, reqd])
      expect(shape(toFormFields(draft))).toEqual(
        shape(toFormFields(draftFromCopy(COPY, CATALOG))),
      )
      expect(getCopiedLine(shot, draft)).toContain(
        'I copied 5 fields from your screenshot, in 2 sections.',
      )
    })

    it('takes PNG, JPG and WebP images under 5 MB', () => {
      expect(getShotProblem({ name: 'Form.PNG', size: 1000 })).toBe('')
      expect(getShotProblem({ name: 'form.webp', size: 1000 })).toBe('')
      expect(getShotProblem({ name: 'form.pdf', size: 1000 })).toContain(
        'PNG, JPG or WebP',
      )
      expect(getShotProblem({ name: 'form.jpg', size: 6_000_000 })).toContain(
        'under 5 MB',
      )
    })

    it('reads a pasted image, not pasted text', () => {
      const image = new File(['x'], 'image.png', { type: 'image/png' })
      expect(getPastedImage({ clipboardData: { files: [image] } })).toBe(image)
      expect(getPastedImage({ clipboardData: { files: [] } })).toBeNull()
    })

    it('starts from the contact page found, else the website, else the email domain', () => {
      expect(
        getCopyPrefill({
          contactUrl: 'https://acme.com/contact/',
          website: 'acme.com',
        }),
      ).toBe('acme.com/contact')
      expect(getCopyPrefill({ website: 'acme.com' }, 'mail.com')).toBe(
        'acme.com',
      )
      expect(getCopyPrefill({}, 'acme.io')).toBe('acme.io')
    })
  })

  it('leaves out the break of an untitled first section that had none', () => {
    const draft = createDraft(CATALOG)
    expect(toFormFields(draft).map((row) => row.fieldname)).toEqual([
      'first_name',
      'last_name',
      'email',
      'phone',
    ])
    draft.sections[0].label = 'You'
    const [first] = toFormFields(draft)
    expect(first).toMatchObject({ fieldtype: 'Section Break', label: 'You' })
    expect(first.fieldname).toMatch(/^section_break_/)
  })

  it('keeps every field when two columns go down to one', () => {
    const draft = draftFromConfig(TWO_SECTIONS, CATALOG)
    setColumns(draft.sections[0], 1)
    expect(keysOf(draft)[0]).toEqual([['first_name', 'email']])
  })

  it('never takes a field the doctype requires off the form', () => {
    const draft = createDraft(CATALOG)
    expect(removeFromForm(draft, 'first_name')).toBe(false)
    expect(removeFromForm(draft, 'phone')).toBe(true)
    expect(shown(draft)).toEqual(['first_name', 'last_name', 'email'])
  })

  it("applies Flow's fill on a copy: puts matches on, adds known fields, makes the rest", () => {
    const draft = createDraft(CATALOG)
    const next = applyPrefill(draft, CATALOG, [
      'organization',
      'No. of employees',
      'Your message',
    ])
    expect(shown(next)).toEqual([
      'first_name',
      'last_name',
      'email',
      'phone',
      'organization',
      'no_of_employees',
      'Your message',
    ])
    expect(next.rows.at(-1)).toMatchObject({ isNew: true, type: 'long' })
    expect(shown(draft)).toHaveLength(4)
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
    const [first, , email] = createDraft(CATALOG).rows
    expect(getTypeLabel(first)).toBe('Text')
    expect(getTypeLabel(email)).toBe('Email')
    expect(getTypeLabel(newField('Budget', 'number'))).toBe('Number')
  })

  it('blocks a save with no field, an empty label, title or hidden value', () => {
    const fresh = () => createDraft(CATALOG, HIDDEN_SEED)
    expect(isBlocked(fresh())).toBe(false)

    const noFields = fresh()
    noFields.sections[0].columns[0].keys = []
    expect(isBlocked(noFields)).toBe(true)

    const emptyLabel = fresh()
    addToForm(emptyLabel, newField('  '))
    expect(isBlocked(emptyLabel)).toBe(true)

    const noTitle = fresh()
    noTitle.title = ' '
    expect(isBlocked(noTitle)).toBe(true)

    const noStatus = fresh()
    noStatus.hidden[0].default = ''
    expect(isBlocked(noStatus)).toBe(true)
  })

  it('lists only new fields on the form and not made yet, as Custom Field values', () => {
    const draft = createDraft(CATALOG)
    const work = newField('Work email', 'email')
    addToForm(draft, work)
    draft.rows.push(newField('Notes', 'long'))
    addToForm(draft, { ...newField('Budget', 'number'), fieldname: 'budget' })
    expect(getNewFields(draft)).toEqual([
      {
        key: work.key,
        label: 'Work email',
        fieldtype: 'Data',
        options: 'Email',
      },
    ])
  })

  it('sends the description, button label and hidden values every time', () => {
    const draft = draftFromConfig(TWO_SECTIONS, CATALOG)
    draft.hidden[0].default = 'Qualified'
    expect(getChanges(draft)).toEqual({
      title: 'Talk to us',
      description: 'We reply in a day.',
      submit_button_label: 'Send',
      hidden_fields: [{ ...HIDDEN_SEED[0], default: 'Qualified' }],
    })
  })

  it('gives the preview sections of columns, the fields flat, and the embed site', () => {
    const draft = draftFromConfig(TWO_SECTIONS, CATALOG)
    addToForm(draft, newField('Budget', 'number'))
    const form = toPreviewForm(draft, 'acme.com')
    expect(form).toMatchObject({
      title: 'Talk to us',
      description: 'We reply in a day.',
      submitLabel: 'Send',
      site: 'acme.com',
    })
    expect(form.sections).toEqual([
      {
        label: 'You',
        columns: [
          [{ label: 'Name', fieldtype: 'Data', reqd: true }],
          [{ label: 'Work email', fieldtype: 'Data', reqd: false }],
        ],
      },
      {
        label: 'Company',
        columns: [
          [
            { label: 'Organization', fieldtype: 'Data', reqd: false },
            { label: 'Budget', fieldtype: 'Int', reqd: false },
          ],
        ],
      },
    ])
    expect(form.fields.map((field) => field.label)).toEqual([
      'Name',
      'Work email',
      'Organization',
      'Budget',
    ])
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
    const draft = createDraft(CATALOG, HIDDEN_SEED)
    addToForm(draft, budget)
    createLeadFields.mockResolvedValue({ [budget.key]: 'custom_budget' })

    const result = await publisher.publish(draft, { route: 'contact-us' })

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
      submit_button_label: 'Submit',
      hidden_fields: HIDDEN_SEED,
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
    const draft = createDraft(CATALOG)
    addToForm(draft, budget)
    createLeadFields.mockResolvedValue({ [budget.key]: 'custom_budget' })
    call.mockImplementation((method) =>
      method.endsWith('set_published')
        ? Promise.reject(new Error('Set a default value'))
        : Promise.resolve(saved),
    )
    await expect(publisher.publish(draft)).rejects.toThrow()

    createLeadFields.mockResolvedValue({})
    call.mockImplementation(() => Promise.resolve(saved))
    await publisher.publish(draft)
    expect(createLeadFields).toHaveBeenLastCalledWith([])
    expect(call.mock.calls.at(-2)[1].name).toBe('contact-us')
  })

  it('saves new domains once, as published, and skips unchanged ones', async () => {
    const publisher = start()
    createLeadFields.mockResolvedValue({})
    await publisher.publish(createDraft(CATALOG))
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

  function mountPiece({ status, change = false, steps = {} }) {
    setup = {
      status,
      state: reactive({ busy: false, open: { key: 'form', change }, steps }),
      setupPreview: reactive({ brand: {}, form: {} }),
      say: vi.fn(),
      finishPiece: vi.fn(() => Promise.resolve(true)),
      skipPiece: vi.fn(),
      cancelChange: vi.fn(),
    }
    root = document.createElement('div')
    app = createApp(FormPiece)
    app.config.globalProperties.__ = __
    app.provide('flowSetup', setup)
    app.mount(root)
    resources['crm.api.settings.ui.get_form_fields'].data = CATALOG
    resources['crm.api.settings.ui.get_hidden_seed'].data = HIDDEN_SEED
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
    expect(root.querySelector('[role="status"]')).not.toBeNull()
    expect(button('Undo my changes')).toBeNull()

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
    expect(button('Undo my changes')).toBeNull()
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

  it('outlines sections, columns and the fields off the form', async () => {
    const status = reactive({
      data: {
        forms: [{ name: 'contact-us', doc_type: 'CRM Lead', published: 0 }],
      },
      fetched: true,
    })
    await mountPiece({ status })
    config().data = { ...SAVED, ...TWO_SECTIONS }
    await nextTick()
    const text = root.textContent
    for (const line of ['You', '2 columns', 'Column 2', 'Company']) {
      expect(text).toContain(line)
    }
    expect(text).toContain('Not on the form')
    expect(text).toContain('3 fields on the form')
    expect(labels()).toEqual([
      'Name',
      'Work email',
      'Organization',
      'Job Title',
    ])
    expect(setup.setupPreview.form.sections[0].columns).toHaveLength(2)
  })

  describe('asking whether the site has a form', () => {
    const NO_FORMS = () => reactive({ data: { forms: [] }, fetched: true })
    const rows = () =>
      [...root.querySelectorAll('button[type="button"]')].map((row) =>
        row.textContent.trim(),
      )
    const row = (label) =>
      [...root.querySelectorAll('button[type="button"]')].find(
        (entry) => entry.textContent.trim() === label,
      )
    const said = () => setup.say.mock.calls

    afterEach(() => forgetLinkLater())

    it('asks first when setup has made no form, with Skip and no solid button', async () => {
      await mountPiece({ status: NO_FORMS() })
      expect(said()).toEqual([
        ['flow', 'Do you already have a contact form on your website?'],
      ])
      expect(rows()).toEqual(['No, make one here', 'Yes, my site has one'])
      expect(button('Skip the form')).not.toBeNull()
      expect(root.querySelector('button[variant="solid"]')).toBeNull()
      expect(labels()).toEqual([])
    })

    it('No opens the fields of a fresh form', async () => {
      await mountPiece({ status: NO_FORMS() })
      row('No, make one here').click()
      await nextTick()
      expect(said().at(-1)).toEqual(['me', 'No, make one here'])
      expect(labels()[0]).toBe('First Name')
      expect(button('Publish form')).not.toBeNull()
    })

    it('Yes offers to copy the form, a fresh one or keeping it, with no Skip', async () => {
      await mountPiece({ status: NO_FORMS() })
      row('Yes, my site has one').click()
      await nextTick()
      expect(said().at(-2)).toEqual(['me', 'Yes, my site has one'])
      expect(said().at(-1)[1]).toContain("don't reach the CRM")
      expect(rows()).toEqual([
        'Copy my form into the CRM',
        'Make a fresh form',
        'Keep my form, link it later',
      ])
      expect(button('Skip the form')).toBeNull()

      row('Make a fresh form').click()
      await nextTick()
      expect(labels()[0]).toBe('First Name')
    })

    it('link it later puts the step off and offers the sheet for past entries', async () => {
      await mountPiece({ status: NO_FORMS(), steps: { import: 'off' } })
      row('Yes, my site has one').click()
      await nextTick()
      row('Keep my form, link it later').click()
      await nextTick()
      const [key, options] = setup.finishPiece.mock.calls[0]
      expect(key).toBe('form')
      expect(options).toMatchObject({
        status: 'skipped',
        line: 'Using your own form · link it later',
        next: { key: 'import', offer: 'past_entries' },
      })
      expect(options.next.lines[0]).toContain('past entries')
      expect(isLinkLater()).toBe(true)
    })

    it('link it later with a sheet already imported only says where the step waits', async () => {
      await mountPiece({ status: NO_FORMS(), steps: { import: 'done' } })
      row('Yes, my site has one').click()
      await nextTick()
      row('Keep my form, link it later').click()
      await nextTick()
      const { next } = setup.finishPiece.mock.calls[0][1]
      expect(next.key).toBeUndefined()
      expect(next.lines[0]).toContain('Still to do')
    })

    it('a failed save forgets the link-later choice', async () => {
      await mountPiece({ status: NO_FORMS() })
      setup.finishPiece.mockResolvedValueOnce(false)
      row('Yes, my site has one').click()
      await nextTick()
      row('Keep my form, link it later').click()
      await new Promise((resolve) => setTimeout(resolve))
      expect(isLinkLater()).toBe(false)
    })

    it('a Change with no saved form asks again, with Keep it as it was', async () => {
      await mountPiece({ status: NO_FORMS(), change: true })
      expect(rows()).toEqual(['No, make one here', 'Yes, my site has one'])
      expect(button('Keep it as it was')).not.toBeNull()
      row('Yes, my site has one').click()
      await nextTick()
      expect(button('Keep it as it was')).not.toBeNull()
    })

    it("Flow's fill goes straight to the fields", async () => {
      await mountPiece({ status: NO_FORMS() })
      setup.state.open = {
        ...setup.state.open,
        prefill: { title: 'Talk to us' },
      }
      await nextTick()
      expect(rows()).toEqual([])
      expect(labels()[0]).toBe('First Name')
    })

    const COPIED = {
      url: 'https://acme.com/contact',
      title: 'Write to us',
      sections: [{ label: '', columns: 1 }],
      fields: [
        {
          label: 'Name',
          type: 'text',
          required: true,
          lead_field: 'first_name',
          section: 0,
          column: 1,
        },
        {
          label: 'Message',
          type: 'long',
          required: false,
          lead_field: '',
          section: 0,
          column: 1,
        },
      ],
      more_fields: 0,
      reason: '',
      provider: '',
    }

    async function openCopy() {
      await mountPiece({ status: NO_FORMS() })
      setup.setupPreview.brand = {
        website: 'acme.com',
        contactUrl: 'https://acme.com/contact',
      }
      row('Yes, my site has one').click()
      await nextTick()
      row('Copy my form into the CRM').click()
      await nextTick()
    }

    it('copies a page form into the editor, with Publish form the one solid button', async () => {
      await openCopy()
      expect(
        root
          .querySelector('[aria-label="Page with your form"]')
          .getAttribute('modelvalue'),
      ).toBe('acme.com/contact')
      call.mockResolvedValueOnce(COPIED)
      button('Copy the form').click()
      await vi.waitFor(() => expect(editor.props.open).toBe(true))
      expect(call).toHaveBeenCalledWith('crm.api.setup.read_form', {
        url: 'acme.com/contact',
      })
      expect(said().at(-2)).toEqual(['me', 'acme.com/contact'])
      expect(said().at(-1)[1]).toContain(
        'I copied 2 fields from acme.com/contact',
      )
      expect(labels()).toEqual(['Name', 'Message', 'Organization', 'Job Title'])
      expect(root.querySelectorAll('button[variant="solid"]')).toHaveLength(1)
      expect(button('Publish form')).not.toBeNull()
      expect(setup.finishPiece).not.toHaveBeenCalled()
    })

    it('a page with no form says why and offers a screenshot as the solid button', async () => {
      await openCopy()
      call.mockResolvedValueOnce({
        ...COPIED,
        fields: [],
        sections: [],
        reason: 'script_form',
        provider: 'HubSpot',
      })
      button('Copy the form').click()
      await vi.waitFor(() => expect(button('Make a fresh form')).not.toBeNull())
      expect(said().at(-1)[1]).toContain('comes from HubSpot')
      expect(said().at(-1)[1]).toContain('Drop a screenshot of the form')
      expect(button('Choose a screenshot').getAttribute('variant')).toBe(
        'solid',
      )
      expect(button('Make a fresh form').getAttribute('variant')).toBe('ghost')
      expect(button('Copy the form')).toBeNull()
      expect(root.querySelectorAll('button[variant="solid"]')).toHaveLength(1)
      expect(root.textContent).toContain(
        'Drop a screenshot of the form here (.png, .jpg)',
      )
      button('Make a fresh form').click()
      await nextTick()
      expect(labels()[0]).toBe('First Name')
    })

    it('the card offers a screenshot beside the page, Copy the form the one solid button', async () => {
      await openCopy()
      expect(root.textContent).toContain(
        'Or drop a screenshot of the form here (.png, .jpg)',
      )
      expect(button('Choose a screenshot').getAttribute('variant')).toBe(
        'ghost',
      )
      expect(button('Copy the form').getAttribute('variant')).toBe('solid')
      expect(root.querySelectorAll('button[variant="solid"]')).toHaveLength(1)
      expect(root.querySelector('input[type="file"]').accept).toBe(
        '.png,.jpg,.jpeg,.webp',
      )
    })

    it('copies a chosen screenshot into the editor through a private upload', async () => {
      await openCopy()
      let read
      upload.mockResolvedValueOnce({ file_url: '/private/files/form.png' })
      call.mockReturnValueOnce(new Promise((resolve) => (read = resolve)))
      const input = root.querySelector('input[type="file"]')
      const image = new File(['x'], 'form.png', { type: 'image/png' })
      Object.defineProperty(input, 'files', { value: [image] })
      input.dispatchEvent(new Event('change'))
      await vi.waitFor(() =>
        expect(root.textContent).toContain('Reading form.png'),
      )
      expect(upload).toHaveBeenCalledWith(image, { private: true })
      expect(call).toHaveBeenCalledWith('crm.api.setup.read_form_image', {
        file_url: '/private/files/form.png',
      })
      expect(root.textContent).toContain('This can take a minute')
      expect(button('Stop')).not.toBeNull()
      expect(button('Copy the form').getAttribute('disabled')).not.toBeNull()
      read({ ...COPIED, url: '' })
      await vi.waitFor(() => expect(editor.props.open).toBe(true))
      expect(said().at(-2)).toEqual(['me', 'form.png'])
      expect(said().at(-1)[1]).toContain(
        'I copied 2 fields from your screenshot',
      )
      expect(labels()).toEqual(['Name', 'Message', 'Organization', 'Job Title'])
    })

    it('a Stop during the upload deletes the upload instead of reading it', async () => {
      await openCopy()
      let uploaded
      upload.mockReturnValueOnce(new Promise((resolve) => (uploaded = resolve)))
      call.mockClear()
      call.mockResolvedValueOnce(undefined)
      const input = root.querySelector('input[type="file"]')
      Object.defineProperty(input, 'files', {
        value: [new File(['x'], 'form.png', { type: 'image/png' })],
      })
      input.dispatchEvent(new Event('change'))
      await vi.waitFor(() =>
        expect(root.textContent).toContain('Uploading form.png'),
      )
      button('Stop').click()
      uploaded({ file_url: '/private/files/form.png' })
      await vi.waitFor(() =>
        expect(call).toHaveBeenCalledWith('crm.api.setup.discard_form_image', {
          file_url: '/private/files/form.png',
        }),
      )
      expect(call).not.toHaveBeenCalledWith(
        'crm.api.setup.read_form_image',
        expect.anything(),
      )
      expect(editor.props.open).not.toBe(true)
    })

    it('a pasted image is read; a wrong file says why without uploading', async () => {
      await openCopy()
      upload.mockClear()
      const paste = new Event('paste')
      paste.clipboardData = {
        files: [new File(['x'], 'notes.txt', { type: 'image/png' })],
      }
      document.dispatchEvent(paste)
      await nextTick()
      expect(root.textContent).toContain('Use a PNG, JPG or WebP image')
      expect(upload).not.toHaveBeenCalled()

      upload.mockResolvedValueOnce({ file_url: '/private/files/image.png' })
      call.mockResolvedValueOnce({
        ...COPIED,
        url: '',
        fields: [],
        sections: [],
        reason: 'not_a_form',
      })
      paste.clipboardData = {
        files: [new File(['x'], 'image.png', { type: 'image/png' })],
      }
      document.dispatchEvent(paste)
      await vi.waitFor(() =>
        expect(said().at(-1)[1]).toContain(
          "couldn't see a form in that screenshot",
        ),
      )
      expect(button('Choose a screenshot').getAttribute('variant')).toBe(
        'solid',
      )
    })

    it('Back goes to the three rows without asking again', async () => {
      await openCopy()
      const asked = said().length
      button('Back').click()
      await nextTick()
      expect(said().slice(asked)).toEqual([['me', 'Back']])
      expect(rows()).toEqual([
        'Copy my form into the CRM',
        'Make a fresh form',
        'Keep my form, link it later',
      ])
    })

    it('a saved form opens its fields, not the question', async () => {
      const status = reactive({
        data: {
          forms: [{ name: 'contact-us', doc_type: 'CRM Lead', published: 0 }],
        },
        fetched: true,
      })
      await mountPiece({ status })
      config().data = SAVED
      await nextTick()
      expect(said()).toEqual([])
      expect(labels()[0]).toBe('Work email')
    })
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

    it('opens the editor from the embed stage, and offers Update form only after edits', async () => {
      rememberPublished('contact-us')
      await mountPiece({ status: status() })
      config().data = LIVE
      await nextTick()
      expect(button('Edit fields')).toBeNull()
      button('Edit form').click()
      await nextTick()
      expect(editor.props.open).toBe(true)
      expect(editor.props.draft.title).toBe('Contact us')
      expect(button('Update form')).toBeNull()

      // Done with no change: the usual row stays
      editor.emit(
        'update:draft',
        JSON.parse(JSON.stringify(editor.props.draft)),
      )
      editor.emit('update:open', false)
      await nextTick()
      expect(button('Update form')).toBeNull()
      expect(button('Get embed code')).not.toBeNull()

      const edited = JSON.parse(JSON.stringify(editor.props.draft))
      edited.submitLabel = 'Send'
      editor.emit('update:draft', edited)
      await nextTick()
      expect(button('Update form')).not.toBeNull()
      expect(button('Get embed code')).toBeNull()
      expect(setup.setupPreview.form.submitLabel).toBe('Send')

      button('Undo my changes').click()
      await nextTick()
      expect(button('Update form')).toBeNull()
      expect(button('Get embed code')).not.toBeNull()
      expect(setup.setupPreview.form.submitLabel).toBe('Submit')
    })

    it('opens the editor from the fields stage', async () => {
      await mountPiece({ status: status() })
      config().data = LIVE
      await nextTick()
      button('Open editor').click()
      await nextTick()
      expect(editor.props).toMatchObject({ open: true, maxColumns: 2 })
      expect(editor.props.catalog).toEqual(CATALOG)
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
