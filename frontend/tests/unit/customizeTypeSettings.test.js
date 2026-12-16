import { createApp, h, nextTick } from 'vue'
import { afterEach, describe, expect, it, vi } from 'vitest'
import {
  getFieldChoices,
  getMissingError,
  getMissingSetting,
  getTypeSettings,
} from '@/components/CustomizeDialog/typeSettings'

// frappe-ui's controls as plain elements: a row's control and its props are what is tested
// an input that shows the value and sends what is typed
const stub = (name) => ({
  name,
  inheritAttrs: false,
  props: ['modelValue', 'options', 'placeholder', 'disabled'],
  emits: ['update:modelValue'],
  setup:
    (props, { emit }) =>
    () =>
      h('input', {
        'data-control': name,
        'data-disabled': String(Boolean(props.disabled)),
        value: String(props.modelValue ?? ''),
        onInput: (event) => emit('update:modelValue', event.target.value),
      }),
})
function type(input, text) {
  input.value = text
  input.dispatchEvent(new Event('input'))
}
vi.mock('frappe-ui', () => ({
  Combobox: stub('Combobox'),
  Select: stub('Select'),
  Textarea: stub('Textarea'),
  TextInput: stub('TextInput'),
  Button: stub('Button'),
  Tooltip: {
    setup:
      (_, { slots }) =>
      () =>
        slots.default?.(),
  },
}))
vi.mock('@/components/CustomizeDialog/LinkTargetInput.vue', () => ({
  default: stub('LinkTargetInput'),
}))
vi.mock('@/components/CustomizeDialog/LinkFiltersControl.vue', () => ({
  default: stub('LinkFiltersControl'),
}))

const field = (fieldtype, extra = {}) => ({
  fieldname: 'f',
  label: 'F',
  fieldtype,
  options: '',
  is_custom_field: true,
  ...extra,
})
const fresh = (fieldtype, extra = {}) =>
  field(fieldtype, { is_new: true, optionRows: [], linksTo: '', ...extra })
const rowOf = (one) => getTypeSettings(one)[0]

describe('Customize dialog: a type’s own setting', () => {
  it('each type gets its row, labelled as ruled', () => {
    const rows = {
      Table: ['Rows of', 'table', 'must'],
      'Table MultiSelect': ['Rows of', 'table', 'must'],
      'Dynamic Link': ['Record type', 'field', 'must'],
      Image: ['Shows file from', 'field', 'asks'],
      HTML: ['Content', 'area', 'asks'],
      Autocomplete: ['Options', 'options', undefined],
      Data: ['Format', 'select', undefined],
      Code: ['Language', 'select', undefined],
      Currency: ['Currency from', 'field', undefined],
      Rating: ['Stars', 'select', undefined],
      'Attachment Gallery': ['Files shown', 'filters', undefined],
      'Read Only': ['Fetch from', 'text', undefined],
      Button: ['Color', 'select', undefined],
    }
    for (const [fieldtype, [label, kind, need]] of Object.entries(rows)) {
      const row = rowOf(field(fieldtype))
      expect([row.label, row.kind, row.need], fieldtype).toEqual([
        label,
        kind,
        need,
      ])
    }
    for (const fieldtype of ['Heading', 'Signature', 'Int', 'Check'])
      expect(getTypeSettings(field(fieldtype)), fieldtype).toEqual([])
  })

  it('a Table MultiSelect lists only tables with a Link field', () => {
    expect(rowOf(field('Table')).hasLinkField).toBe(false)
    expect(rowOf(field('Table MultiSelect')).hasLinkField).toBe(true)
  })

  it('writes its own property: options for most, else fetch_from, button_color, link_filters', () => {
    expect(rowOf(field('Table')).key).toBe('options')
    expect(rowOf(field('Read Only')).key).toBe('fetch_from')
    expect(rowOf(field('Button')).key).toBe('button_color')
    expect(rowOf(field('Attachment Gallery'))).toMatchObject({
      key: 'link_filters',
      doctype: 'File',
    })
  })

  it('offers what Frappe takes: Data formats, Rating 3 to 10 shown as 5 when empty', () => {
    expect(rowOf(field('Data')).options.map((o) => o.value)).toEqual([
      '',
      'Email',
      'Phone',
      'URL',
      'Name',
      'Barcode',
      'IBAN',
    ])
    const stars = rowOf(field('Rating'))
    expect(stars.emptyValue).toBe('5')
    expect(stars.options.map((o) => o.value)).toEqual([
      '3',
      '4',
      '5',
      '6',
      '7',
      '8',
      '9',
      '10',
    ])
  })

  it('a Barcode keeps Format and Copy value to as JSON in its options', () => {
    const barcode = field('Barcode', {
      options: '{"format":"EAN","valueField":"sku"}',
    })
    const [format, valueField] = getTypeSettings(barcode)
    expect([format.value, valueField.value]).toEqual(['EAN', 'sku'])
    expect(JSON.parse(format.toValue('UPC', barcode))).toEqual({
      format: 'UPC',
      valueField: 'sku',
    })
    const plain = field('Barcode')
    expect(format.toValue('', plain)).toBe('')
    expect(
      getTypeSettings(field('Barcode', { options: 'junk' }))[0].value,
    ).toBe('')
  })

  it('a standard field’s options are locked but for Read Only, HTML and Data', () => {
    const standard = (fieldtype) => field(fieldtype, { is_custom_field: false })
    expect(rowOf(standard('Table')).isLocked).toBe(true)
    expect(rowOf(standard('Currency')).isLocked).toBe(true)
    expect(rowOf(standard('HTML')).isLocked).toBe(false)
    expect(rowOf(standard('Data')).isLocked).toBe(false)
    // fetch_from and button_color are not options
    expect(rowOf(standard('Read Only')).isLocked).toBe(false)
    expect(rowOf(standard('Button')).isLocked).toBe(false)
    expect(rowOf(field('Table')).isLocked).toBe(false)
  })

  it('field rows list this doctype’s saved fields that fit, by label', () => {
    const fields = {
      ref_type: field('Link', {
        fieldname: 'ref_type',
        label: 'Ref Type',
        options: 'DocType',
      }),
      org: field('Link', {
        fieldname: 'org',
        label: 'Org',
        options: 'CRM Organization',
      }),
      kind: field('Select', { fieldname: 'kind', label: 'Kind' }),
      logo: field('Attach Image', { fieldname: 'logo', label: 'Logo' }),
      cur: field('Link', {
        fieldname: 'cur',
        label: 'Cur',
        options: 'Currency',
      }),
      'new:1': fresh('Select', { fieldname: 'new:1', label: 'Unsaved' }),
    }
    const choices = (fieldtype) =>
      getFieldChoices(fields, rowOf(field(fieldtype))).map((c) => c.value)
    expect(choices('Dynamic Link')).toEqual(['kind', 'ref_type'])
    expect(choices('Image')).toEqual(['logo'])
    expect(choices('Currency')).toEqual(['cur'])
  })
})

describe('Customize dialog: an incomplete field', () => {
  it('a new field says what it needs until it has it', () => {
    expect(getMissingSetting(fresh('Table'))).toBe('Choose a table')
    expect(getMissingSetting(fresh('Table', { options: 'CRM Products' }))).toBe(
      '',
    )
    expect(getMissingSetting(fresh('Dynamic Link'))).toBe(
      'Choose a record type field',
    )
    expect(getMissingSetting(fresh('Image'))).toBe('Choose a file field')
    expect(getMissingSetting(fresh('HTML', { options: '  ' }))).toBe(
      'Add its content',
    )
    expect(getMissingSetting(fresh('Select'))).toBe('Add an option')
    expect(getMissingSetting(fresh('Select', { optionRows: ['A'] }))).toBe('')
    expect(getMissingSetting(fresh('Link'))).toBe('Choose a record type')
    expect(getMissingSetting(fresh('Data'))).toBe('')
  })

  it('a saved field needs only what Frappe requires', () => {
    expect(getMissingSetting(field('Image'))).toBe('')
    expect(getMissingSetting(field('HTML'))).toBe('')
    expect(getMissingSetting(field('Table'))).toBe('Choose a table')
  })

  it('Save’s reason names what is missing', () => {
    expect(getMissingError(fresh('Table'))).toBe(
      'Choose the table whose rows this field holds.',
    )
    expect(getMissingError(fresh('Link'))).toBe(
      'Choose the record type it links to.',
    )
  })
})

describe('Customize dialog: the setting rows in the panel', () => {
  let app
  afterEach(() => app?.unmount())

  async function mount(props) {
    const { default: TypeSettingRows } = await import(
      '@/components/CustomizeDialog/TypeSettingRows.vue'
    )
    const changes = []
    const root = document.createElement('div')
    app = createApp({
      render: () =>
        h(TypeSettingRows, {
          fields: {},
          canChange: true,
          ...props,
          onChange: (key, value) => changes.push([key, value]),
        }),
    })
    app.config.globalProperties.__ = globalThis.__
    app.mount(root)
    await nextTick()
    return { root, changes }
  }

  it('a Table’s row is required, and says why once Save stopped at it', async () => {
    const { root } = await mount({ field: fresh('Table') })
    expect(root.textContent).toContain('Rows of')
    expect(root.querySelector('.text-ink-red-4')?.textContent).toBe('*')
    expect(root.textContent).not.toContain('Choose the table')
    app.unmount()

    const stopped = await mount({
      field: fresh('Table'),
      error: 'Choose the table whose rows this field holds.',
    })
    expect(
      stopped.root.querySelector('.text-ink-red-5')?.textContent,
    ).toContain('Choose the table whose rows this field holds.')
  })

  it('a locked setting is shown, not changed', async () => {
    const { root } = await mount({
      field: field('Table', {
        is_custom_field: false,
        options: 'CRM Products',
      }),
    })
    const control = root.querySelector('[data-control="LinkTargetInput"]')
    expect(control.value).toBe('CRM Products')
    expect(control.dataset.disabled).toBe('true')
  })

  it('Autocomplete’s option rows write its options text', async () => {
    const { root, changes } = await mount({
      field: field('Autocomplete', { options: 'Inbound\nReferral' }),
    })
    const inputs = root.querySelectorAll('[data-control="TextInput"]')
    expect([...inputs].map((input) => input.value)).toEqual([
      'Inbound',
      'Referral',
      '',
    ])
    type(inputs[2], 'Event')
    expect(changes).toEqual([['options', 'Inbound\nReferral\nEvent']])
  })

  it('a Table’s pick writes its options; a Button’s color its button_color', async () => {
    const table = await mount({ field: fresh('Table') })
    type(table.root.querySelector('input'), 'CRM Products')
    expect(table.changes).toEqual([['options', 'CRM Products']])
    app.unmount()

    const button = await mount({ field: field('Button') })
    type(button.root.querySelector('[data-control="Select"]'), 'Primary')
    expect(button.changes).toEqual([['button_color', 'Primary']])
  })
})
