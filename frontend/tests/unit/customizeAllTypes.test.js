import { createApp, h, nextTick, reactive, ref } from 'vue'
import { afterEach, describe, expect, it, vi } from 'vitest'
import {
  COMMON_TYPES,
  NEW_FIELD_TYPES,
} from '@/components/CustomizeDialog/fieldTypes'
import {
  TYPE_GROUPS,
  getTypeGroups,
  useTypeDrill,
} from '@/components/CustomizeDialog/typeDrill'

// frappe-ui as plain elements: what the list offers is what is tested
const pass = (tag) => ({
  inheritAttrs: false,
  setup:
    (_, { slots, attrs }) =>
    () =>
      h(tag, attrs, slots.default?.()),
})
const Button = {
  inheritAttrs: false,
  props: ['label', 'icon'],
  setup:
    (props, { attrs }) =>
    () =>
      h('button', { ...attrs, 'data-icon': props.icon }, props.label),
}
const TextInput = {
  props: ['modelValue', 'placeholder'],
  emits: ['update:modelValue'],
  setup:
    (props, { emit }) =>
    () =>
      h('input', {
        'data-search': '',
        value: props.modelValue,
        onInput: (event) => emit('update:modelValue', event.target.value),
      }),
}
// the picker: its search line (with the prefix slot) and its options as props
const comboboxProps = ref(null)
const Combobox = {
  inheritAttrs: false,
  props: ['options', 'placeholder', 'emptyText', 'query', 'open'],
  emits: ['update:query', 'update:open'],
  setup(props, { emit, slots, attrs }) {
    return () => {
      comboboxProps.value = props
      return h('div', [
        slots['search-prefix']?.({ focus: () => {} }),
        h('input', {
          ...attrs,
          'data-search': '',
          value: props.query,
          onInput: (event) => emit('update:query', event.target.value),
        }),
      ])
    }
  },
}
const Draggable = {
  props: ['modelValue'],
  setup:
    (props, { slots }) =>
    () =>
      h(
        'div',
        { 'data-types': '' },
        props.modelValue.map((element) => slots.item({ element })),
      ),
}
vi.mock('frappe-ui', () => ({
  Button,
  Combobox,
  ContextMenu: pass('div'),
  Dropdown: pass('div'),
  Skeleton: pass('span'),
  TextInput,
}))
vi.mock('vuedraggable', () => ({ default: Draggable }))
vi.mock('@/components/GenericRecord/customize/useSortDrag', () => ({
  useSortDrag: () => ({ options: {}, onStart() {}, onEnd() {} }),
}))
vi.mock('@/components/CustomizeDialog/editorMenus', () => ({
  sectionLabel: (section) => section.label,
}))

const { default: AddFieldPicker } = await import(
  '@/components/CustomizeDialog/AddFieldPicker.vue'
)
const { default: FieldsToAdd } = await import(
  '@/components/CustomizeDialog/FieldsToAdd.vue'
)

// a table's row part: no Table, Table MultiSelect or Attachment Gallery
const ROW_PART_TYPES = NEW_FIELD_TYPES.filter(
  (type) =>
    !['Table', 'Table MultiSelect', 'Attachment Gallery'].includes(type),
)

function drillOf(types = NEW_FIELD_TYPES) {
  const query = ref('')
  return {
    query,
    drill: useTypeDrill(
      () => types,
      () => query.value,
    ),
  }
}

describe('All types: groups', () => {
  it('puts every type a new field can have in exactly one group', () => {
    const grouped = TYPE_GROUPS.flatMap((group) => group.types)
    expect(grouped.toSorted()).toEqual(NEW_FIELD_TYPES.toSorted())
    expect(new Set(grouped).size).toBe(grouped.length)
  })

  it('keeps only the types the part offers and leaves out an empty group', () => {
    const groups = getTypeGroups(['Data', 'Int', 'Signature'])
    expect(groups.map((group) => [group.label, group.types])).toEqual([
      ['Text', ['Data']],
      ['Number', ['Int']],
      ['Files and media', ['Signature']],
    ])
  })
})

describe('All types: steps', () => {
  it('rests on the common types with an All types row counting every type', () => {
    const { drill } = drillOf()
    expect(drill.step.value).toBe('rest')
    expect(drill.types.value).toEqual(COMMON_TYPES)
    expect(drill.hasAllTypesRow.value).toBe(true)
    expect(drill.allCount.value).toBe(NEW_FIELD_TYPES.length)
  })

  it('opens the eight groups, then a group, and steps back one at a time', () => {
    const { drill } = drillOf()
    drill.showAll()
    expect(drill.step.value).toBe('groups')
    expect(drill.types.value).toEqual([])
    expect(drill.groups.value.map((group) => group.label)).toEqual(
      TYPE_GROUPS.map((group) => group.label),
    )
    expect(drill.hasAllTypesRow.value).toBe(false)

    drill.openGroup('Records and tables')
    expect(drill.step.value).toBe('group')
    expect(drill.types.value).toEqual([
      'Link',
      'Dynamic Link',
      'Table',
      'Table MultiSelect',
    ])

    drill.back()
    expect(drill.step.value).toBe('groups')
    drill.back()
    expect(drill.step.value).toBe('rest')
  })

  it('finds any type from every step', () => {
    const { drill, query } = drillOf()
    query.value = 'sig'
    expect(drill.types.value).toEqual(['Signature'])
    expect(drill.hasAllTypesRow.value).toBe(false)
    drill.showAll()
    expect(drill.types.value).toEqual(['Signature'])
    drill.openGroup('Number')
    query.value = 'tab'
    expect(drill.types.value).toEqual(['Table', 'Table MultiSelect'])
    query.value = ''
    expect(drill.types.value).toEqual(TYPE_GROUPS[2].types)
  })

  it('counts and lists only what a part offers', () => {
    const { drill, query } = drillOf(ROW_PART_TYPES)
    expect(drill.allCount.value).toBe(NEW_FIELD_TYPES.length - 3)
    drill.openGroup('Records and tables')
    expect(drill.types.value).toEqual(['Link', 'Dynamic Link'])
    query.value = 'table'
    expect(drill.types.value).toEqual([])
  })

  it('goes back to rest on reset', () => {
    const { drill } = drillOf()
    drill.openGroup('Text')
    drill.reset()
    expect(drill.step.value).toBe('rest')
  })
})

function editorOf(types = NEW_FIELD_TYPES) {
  return {
    state: reactive({ canChangeFields: true }),
    newFieldTypes: types,
    fieldsToAdd: ref([
      { fieldname: 'website', label: 'Website', fieldtype: 'Data' },
    ]),
    createField: vi.fn(),
    addField: vi.fn(),
    preview: vi.fn(),
  }
}

let app
afterEach(() => app?.unmount())
async function mount(component, props) {
  const root = document.createElement('div')
  document.body.append(root)
  app = createApp({ render: () => h(component, props) })
  app.config.globalProperties.__ = globalThis.__
  app.mount(root)
  await nextTick()
  return root
}

describe('All types in the Add field picker', () => {
  const SECTION = { name: 's1', label: 'Deal', columns: [{}] }
  async function setUp(types) {
    const picker = reactive({
      open: vi.fn(),
      close: vi.fn(),
      pickField: vi.fn(),
      pickType: vi.fn(),
      isOpenIn: () => true,
    })
    const root = await mount(AddFieldPicker, {
      editor: editorOf(types),
      picker,
      section: SECTION,
      column: 0,
      doctypeLabel: 'Deal',
    })
    return { root, picker }
  }
  const groupsShown = () =>
    comboboxProps.value.options.map((group) => [
      group.group,
      group.options.map((option) => option.label),
    ])
  const option = (label) =>
    comboboxProps.value.options
      .flatMap((group) => group.options)
      .find((one) => one.label === label)
  const search = (root) => root.querySelector('[data-search]')
  async function type(root, text) {
    search(root).value = text
    search(root).dispatchEvent(new Event('input'))
    await nextTick()
  }

  it('rests on the fields, six types and All types', async () => {
    await setUp()
    expect(groupsShown()).toEqual([
      ['Not on this layout', ['Website']],
      ['New field', [...COMMON_TYPES.slice(0, 6), 'All types']],
    ])
    expect(option('All types').keepOpen).toBe(true)
  })

  it('drills into a group and makes a field of its type', async () => {
    const { root, picker } = await setUp()
    option('All types').onClick()
    await nextTick()
    expect(groupsShown()).toEqual([
      ['All types', TYPE_GROUPS.map((group) => group.label)],
    ])
    expect(comboboxProps.value.placeholder).toBe('Search field types')
    expect(root.querySelector('[data-type-back]')).not.toBeNull()

    option('Records and tables').onClick()
    await nextTick()
    expect(groupsShown()).toEqual([
      [
        'Records and tables',
        ['Link', 'Dynamic Link', 'Table', 'Table MultiSelect'],
      ],
    ])
    option('Table').onClick()
    expect(picker.pickType).toHaveBeenCalledWith('Table')
  })

  it('goes back with the back button, Backspace or ← in an empty search', async () => {
    const { root } = await setUp()
    option('All types').onClick()
    await nextTick()
    option('Text').onClick()
    await nextTick()
    root.querySelector('[data-type-back]').click()
    await nextTick()
    expect(groupsShown()[0][0]).toBe('All types')
    option('Text').onClick()
    await nextTick()
    search(root).dispatchEvent(
      new KeyboardEvent('keydown', { key: 'Backspace' }),
    )
    await nextTick()
    expect(groupsShown()[0][0]).toBe('All types')
    search(root).dispatchEvent(
      new KeyboardEvent('keydown', { key: 'ArrowLeft' }),
    )
    await nextTick()
    expect(groupsShown()[1][1]).toContain('All types')
    expect(root.querySelector('[data-type-back]')).toBeNull()
  })

  it('finds any type from a group, and keeps Backspace for the text', async () => {
    const { root } = await setUp()
    option('All types').onClick()
    await nextTick()
    option('Number').onClick()
    await nextTick()
    await type(root, 'sig')
    expect(groupsShown()).toEqual([['New field', ['Signature']]])
    search(root).dispatchEvent(
      new KeyboardEvent('keydown', { key: 'Backspace' }),
    )
    await nextTick()
    await type(root, '')
    expect(groupsShown()[0][0]).toBe('Number')
  })

  it('finds fields and types from rest, with no All types row', async () => {
    const { root } = await setUp()
    await type(root, 'web')
    expect(groupsShown()).toEqual([['Not on this layout', ['Website']]])
  })

  it('offers only the part’s types', async () => {
    await setUp(ROW_PART_TYPES)
    option('All types').onClick()
    await nextTick()
    option('Records and tables').onClick()
    await nextTick()
    expect(groupsShown()).toEqual([
      ['Records and tables', ['Link', 'Dynamic Link']],
    ])
  })
})

describe('All types in the right panel', () => {
  async function setUp(types) {
    const editor = editorOf(types)
    const root = await mount(FieldsToAdd, {
      editor,
      doctypeLabel: 'Deal',
      partLabel: 'Details',
      rowMenu: () => [],
    })
    return { root, editor }
  }
  const typeRows = (root) =>
    [...root.querySelectorAll('[data-types]')]
      .at(-1)
      ?.querySelectorAll('[data-drag-handle]')
      .values()
      .map((row) => row.textContent.trim())
      .toArray() ?? []
  const buttonOf = (root, text) =>
    [...root.querySelectorAll('button')].find((one) =>
      one.textContent.trim().startsWith(text),
    )
  const typeSearch = (root) =>
    [...root.querySelectorAll('[data-search]')].at(-1)

  it('rests on the common types with an All types row', async () => {
    const { root } = await setUp()
    expect(typeRows(root)).toEqual(COMMON_TYPES)
    expect(buttonOf(root, 'All types').textContent).toContain(
      String(NEW_FIELD_TYPES.length),
    )
  })

  it('lists the groups, opens one and adds a type from it', async () => {
    const { root, editor } = await setUp()
    buttonOf(root, 'All types').click()
    await nextTick()
    for (const group of TYPE_GROUPS)
      expect(buttonOf(root, group.label).textContent).toContain(
        String(group.types.length),
      )
    expect(
      root.querySelector('[aria-label="Back to common types"]'),
    ).not.toBeNull()

    buttonOf(root, 'Files and media').click()
    await nextTick()
    expect(typeRows(root)).toEqual(TYPE_GROUPS[6].types)
    const attach = [...root.querySelectorAll('[data-drag-handle]')].find(
      (row) => row.textContent.trim() === 'Attach Image',
    )
    attach.click()
    expect(editor.createField).toHaveBeenCalledWith('Attach Image')

    root.querySelector('[aria-label="Back to all types"]').click()
    await nextTick()
    expect(buttonOf(root, 'Choice')).toBeDefined()
    root.querySelector('[aria-label="Back to common types"]').click()
    await nextTick()
    expect(typeRows(root)).toEqual(COMMON_TYPES)
  })

  it('finds any type from a group and goes back with Backspace', async () => {
    const { root } = await setUp()
    buttonOf(root, 'All types').click()
    await nextTick()
    buttonOf(root, 'Text').click()
    await nextTick()
    typeSearch(root).value = 'json'
    typeSearch(root).dispatchEvent(new Event('input'))
    await nextTick()
    expect(typeRows(root)).toEqual(['JSON'])
    typeSearch(root).value = ''
    typeSearch(root).dispatchEvent(new Event('input'))
    await nextTick()
    expect(typeRows(root)).toEqual(TYPE_GROUPS[0].types)
    typeSearch(root).dispatchEvent(
      new KeyboardEvent('keydown', { key: 'Backspace' }),
    )
    await nextTick()
    expect(buttonOf(root, 'Date and time')).toBeDefined()
  })

  it('leaves out a group the part offers none of', async () => {
    const { root } = await setUp(
      NEW_FIELD_TYPES.filter((type) => !TYPE_GROUPS[7].types.includes(type)),
    )
    buttonOf(root, 'All types').click()
    await nextTick()
    expect(buttonOf(root, 'Display only')).toBeUndefined()
  })
})
