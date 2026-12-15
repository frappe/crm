import { createApp, h, nextTick, reactive, ref } from 'vue'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { Dialog } from 'frappe-ui'
import { useEditorMenus } from '@/components/CustomizeDialog/editorMenus'
import { getMoreRows } from '@/components/CustomizeDialog/moreProperties'
import {
  filterGroups,
  getPropertyGroups,
  isRowChanged,
} from '@/components/CustomizeDialog/propertyGroups'

vi.mock('@/components/CustomizeDialog/LinkTargetInput.vue', () => ({
  default: { render: () => h('input', { 'data-control': 'LinkTargetInput' }) },
}))
vi.mock('@/components/CustomizeDialog/LinkFiltersControl.vue', () => ({
  default: { render: () => h('button', 'Link filters') },
}))

const { default: FieldProperties } = await import(
  '@/components/CustomizeDialog/FieldProperties.vue'
)
const { default: PropertiesDialog } = await import(
  '@/components/CustomizeDialog/PropertiesDialog.vue'
)

const MORE = [
  'placeholder',
  'fetch_from',
  'fetch_if_empty',
  'link_filters',
  'permlevel',
  'ignore_user_permissions',
  'ignore_versioning',
  'in_import_template',
  'translatable',
  'ignore_xss_filter',
  'mask',
  'in_list_view',
  'in_standard_filter',
  'in_global_search',
  'allow_in_quick_entry',
  'allow_on_submit',
  'print_hide',
  'print_hide_if_no_value',
  'print_width',
  'unique',
  'set_only_once',
  'no_copy',
  'sort_options',
  'precision',
  'non_negative',
  'min_value',
  'max_value',
  'length',
  'hide_days',
  'hide_seconds',
  'make_attachment_public',
]
const field = (fieldtype, extra = {}) => ({
  fieldname: 'deal_value',
  label: 'Deal Value',
  fieldtype,
  options: '',
  allowed_fieldtypes: [fieldtype],
  reqd: 0,
  read_only: 0,
  default: '',
  description: '',
  depends_on: '',
  mandatory_depends_on: '',
  read_only_depends_on: '',
  ...Object.fromEntries(MORE.map((key) => [key, ''])),
  ...extra,
})
const currency = () =>
  field('Currency', { allowed_fieldtypes: ['Currency', 'Float', 'Percent'] })
const titles = (groups) => groups.map((group) => group.title)
const labels = (group) => group.rows.flatMap((row) => row.labels ?? [row.label])

describe('Customize dialog: All properties groups', () => {
  it('puts every property under six headings, General first with the field name', () => {
    const groups = getPropertyGroups(currency(), { isSubmittable: true })
    expect(titles(groups)).toEqual([
      'General',
      'Value',
      'Conditions',
      'Lists and search',
      'Print',
      'Permissions',
    ])
    expect(labels(groups[0])).toEqual([
      'Label',
      'Type',
      'Currency from',
      'Placeholder',
      'Default',
      'Help text',
      'Field name',
    ])
    expect(labels(groups[2])).toEqual(['Visible', 'Required', 'Read-only'])
    expect(labels(groups[3])).toEqual([
      'List column',
      'Quick filter',
      'In quick entry',
      'Import template',
    ])
    expect(labels(groups[5])).toEqual(['Permission level', 'Mask value'])
  })

  it('keeps every More row, and nothing desk-only', () => {
    const types = ['Data', 'Link', 'Select', 'Currency', 'Duration', 'Attach']
    for (const type of types) {
      const one = field(type, { bold: 1, collapsible: 1, hidden: 0 })
      const keys = getPropertyGroups(one, {}).flatMap((group) =>
        group.rows.map((row) => row.key),
      )
      for (const row of getMoreRows(one, {})) expect(keys).toContain(row.key)
      expect(keys).not.toContain('bold')
      expect(keys).not.toContain('collapsible')
    }
  })

  it('a new Link keeps its Links to in General; a field made here has no Type', () => {
    const link = field('Link', { is_new: true, linksTo: '' })
    const general = getPropertyGroups(link)[0]
    expect(labels(general)).toEqual([
      'Label',
      'Links to',
      'Placeholder',
      'Default',
      'Help text',
      'Field name',
    ])
  })

  it('search keeps the rows whose label matches, under their headings', () => {
    const groups = getPropertyGroups(currency())
    const found = filterGroups(groups, ' PR ')
    expect(titles(found)).toEqual(['Value', 'Print'])
    expect(labels(found[0])).toEqual(['Precision'])
    // a setting row matches by its own label
    expect(labels(filterGroups(groups, 'currency')[0])).toEqual([
      'Currency from',
    ])
    expect(filterGroups(groups, 'nothing like it')).toEqual([])
    expect(filterGroups(groups, '  ')).toBe(groups)
  })

  it('a row is changed when one of the properties it writes is', () => {
    const [, , conditions] = getPropertyGroups(currency())
    const required = conditions.rows[1]
    expect(isRowChanged(required, { reqd: 1 })).toBe(true)
    expect(isRowChanged(required, { mandatory_depends_on: 'x' })).toBe(true)
    expect(isRowChanged(required, { depends_on: 'x' })).toBe(false)
    expect(isRowChanged({ key: 'precision' }, { precision: '2' })).toBe(true)
    expect(isRowChanged({ key: 'fieldname', keys: [] }, {})).toBe(false)
  })
})

describe('Customize dialog: the field menu opens All properties', () => {
  it('the right-click and ⋯ menu have All properties for the field', async () => {
    vi.useFakeTimers()
    const editor = {
      isForm: true,
      state: {
        fields: { deal_value: field('Currency') },
        sections: [],
        tabs: [],
        canChangeFields: true,
      },
      tabs: { hasRow: { value: false } },
      canStepField: () => false,
    }
    const opened = []
    const menu = useEditorMenus(editor, 'Details', {}, (fieldname) =>
      opened.push(fieldname),
    ).fieldMenu('deal_value')
    const item = menu
      .flatMap((group) => group.options)
      .find((option) => option.label === 'All properties')
    expect(item.icon).toBe('lucide-sliders-horizontal')
    item.onClick()
    vi.runAllTimers()
    expect(opened).toEqual(['deal_value'])
    vi.useRealTimers()
  })
})

let app
afterEach(() => {
  app?.unmount()
  app = null
  document.body.innerHTML = ''
})

function mount(render) {
  const root = document.createElement('div')
  document.body.append(root)
  app = createApp({ render })
  app.config.globalProperties.__ = globalThis.__
  app.config.warnHandler = () => {}
  app.mount(root)
  return root
}
const settle = async () => {
  for (let i = 0; i < 4; i++) await nextTick()
  await new Promise((resolve) => setTimeout(resolve, 0))
}
const buttonNamed = (name, within = document.body) =>
  [...within.querySelectorAll('button')].find(
    (button) => button.textContent.trim() === name,
  )

describe('Customize dialog: the field panel', () => {
  it('has no More group, and ends with All properties', async () => {
    const opened = []
    const root = mount(() =>
      h(FieldProperties, {
        field: field('Currency'),
        menu: [],
        fields: {},
        canChange: true,
        onAllProperties: () => opened.push(true),
      }),
    )
    await settle()
    expect(root.textContent).not.toContain('More')
    expect(root.textContent).not.toContain('Precision')
    expect(root.textContent).toContain('Help text')
    buttonNamed('All properties', root).click()
    expect(opened).toEqual([true])
  })
})

describe('Customize dialog: the All properties dialog', () => {
  function mountDialog({ changes = {}, isDirty = false } = {}) {
    const one = reactive(currency())
    const isOpen = ref(true)
    const outerOpen = ref(true)
    mount(() => [
      // the Customize dialog under it: Esc never closes it on its own
      h(
        Dialog,
        {
          open: outerOpen.value,
          'onUpdate:open': (value) => (outerOpen.value = value),
          dismissible: false,
          bare: true,
        },
        () => h('div', 'Customize Deal'),
      ),
      h(PropertiesDialog, {
        modelValue: isOpen.value,
        'onUpdate:modelValue': (value) => (isOpen.value = value),
        field: one,
        fields: {},
        canChange: true,
        changes,
        isDirty,
        onChange: (key, value, target) => (target[key] = value),
      }),
    ])
    return { one, isOpen, outerOpen }
  }
  const dialogEl = () =>
    [...document.querySelectorAll('[role=dialog]')].find((el) =>
      el.querySelector('input[aria-label="Search properties"]'),
    )
  const rowNamed = (label) =>
    [...dialogEl().querySelectorAll('.flex.gap-2')].find((row) =>
      row.textContent.trim().startsWith(label),
    )
  const headings = () =>
    [...dialogEl().querySelectorAll('h3')].map((el) => el.textContent.trim())

  it('shows every group under its heading, with the search focused', async () => {
    mountDialog()
    await settle()
    expect(headings()).toEqual([
      'General',
      'Value',
      'Conditions',
      'Lists and search',
      'Print',
      'Permissions',
    ])
    expect(dialogEl().textContent).toContain('deal_value')
    expect(document.activeElement?.getAttribute('aria-label')).toBe(
      'Search properties',
    )
  })

  it('search filters rows; no match says so and clears', async () => {
    mountDialog()
    await settle()
    const search = dialogEl().querySelector(
      'input[aria-label="Search properties"]',
    )
    search.value = 'print'
    search.dispatchEvent(new Event('input'))
    await settle()
    expect(headings()).toEqual(['Print'])
    search.value = 'zzz'
    search.dispatchEvent(new Event('input'))
    await settle()
    expect(headings()).toEqual([])
    expect(dialogEl().textContent).toContain('No property matches “zzz”.')
    buttonNamed('Clear search', dialogEl()).click()
    await settle()
    expect(headings()).toHaveLength(6)
  })

  it('a changed property has a dot, and the dialog says Not saved', async () => {
    mountDialog({ changes: { precision: '2' }, isDirty: true })
    await settle()
    const dots = dialogEl().querySelectorAll(
      '[aria-label="Changed, not saved"]',
    )
    expect(dots).toHaveLength(1)
    expect(rowNamed('Precision').contains(dots[0])).toBe(true)
    expect(dialogEl().textContent).toContain('Not saved')
  })

  it('a change goes into the draft at once, and Done keeps it', async () => {
    const { one, isOpen } = mountDialog()
    await settle()
    const placeholder = rowNamed('Placeholder').querySelector('input')
    placeholder.value = 'Such as 48,000'
    placeholder.dispatchEvent(new Event('input'))
    await settle()
    expect(one.placeholder).toBe('Such as 48,000')
    buttonNamed('Done', dialogEl()).click()
    await settle()
    expect(isOpen.value).toBe(false)
    expect(one.placeholder).toBe('Such as 48,000')
  })

  it('Esc closes only the dialog on top, which is the last layer', async () => {
    const { isOpen, outerOpen } = mountDialog()
    await settle()
    // the Customize dialog's own Esc steps aside while another layer is on top
    const layers = document.querySelectorAll('[data-dismissable-layer]')
    expect(layers[layers.length - 1]).toBe(dialogEl())
    document.activeElement.dispatchEvent(
      new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }),
    )
    await settle()
    expect(isOpen.value).toBe(false)
    expect(outerOpen.value).toBe(true)
  })
})
