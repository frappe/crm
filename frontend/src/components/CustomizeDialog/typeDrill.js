import { computed, ref } from 'vue'
import { COMMON_TYPES } from './fieldTypes'

/** "All types": every type a new field can have, in eight groups. */
export const TYPE_GROUPS = [
  {
    label: 'Text',
    icon: 'lucide-type',
    types: [
      'Data',
      'Email',
      'Phone',
      'Small Text',
      'Text',
      'Long Text',
      'Password',
    ],
  },
  {
    label: 'Rich text and code',
    icon: 'lucide-pilcrow',
    types: ['Text Editor', 'Markdown Editor', 'HTML Editor', 'Code', 'JSON'],
  },
  {
    label: 'Number',
    icon: 'lucide-hash',
    types: ['Int', 'Float', 'Currency', 'Percent', 'Rating', 'Duration'],
  },
  {
    label: 'Date and time',
    icon: 'lucide-calendar',
    types: ['Date', 'Datetime', 'Time'],
  },
  {
    label: 'Choice',
    icon: 'lucide-list',
    types: ['Select', 'Autocomplete', 'Check', 'Color', 'Icon'],
  },
  {
    label: 'Records and tables',
    icon: 'lucide-link',
    types: ['Link', 'Dynamic Link', 'Table', 'Table MultiSelect'],
  },
  {
    label: 'Files and media',
    icon: 'lucide-paperclip',
    types: [
      'Attach',
      'Attach Image',
      'Image',
      'Attachment Gallery',
      'Signature',
      'Barcode',
      'Geolocation',
    ],
  },
  {
    label: 'Display only',
    icon: 'lucide-eye',
    types: ['Heading', 'HTML', 'Button', 'Read Only'],
  },
]

/** The groups with only the `types` a part offers; a group with none is left out. */
export const getTypeGroups = (types) =>
  TYPE_GROUPS.map((group) => ({
    ...group,
    types: group.types.filter((type) => types.includes(type)),
  })).filter((group) => group.types.length)

/**
 * The New field list's steps, the same in the right panel (FieldsToAdd) and
 * the Add field picker: `rest` (the common types, then "All types"),
 * `groups` (the eight groups) and `group` (one group's types). A search
 * finds any type the part offers, from every step. `getTypes` gives the
 * part's types (useLayoutEditor's `newFieldTypes`), `getQuery` the search.
 */
export function useTypeDrill(getTypes, getQuery) {
  const isAll = ref(false)
  const openLabel = ref(null)

  const groups = computed(() => getTypeGroups(getTypes()))
  const group = computed(
    () =>
      (isAll.value &&
        groups.value.find((one) => one.label === openLabel.value)) ||
      null,
  )
  const step = computed(() =>
    !isAll.value ? 'rest' : group.value ? 'group' : 'groups',
  )
  const query = computed(() => getQuery().trim().toLowerCase())

  /** The type rows to show: the search's matches, else the step's types (none on `groups`). */
  const types = computed(() => {
    if (query.value)
      return getTypes().filter((type) =>
        __(type).toLowerCase().includes(query.value),
      )
    if (step.value === 'group') return group.value.types
    if (step.value === 'groups') return []
    return COMMON_TYPES.filter((type) => getTypes().includes(type))
  })

  return {
    groups,
    group,
    step,
    types,
    /** The "All types" row shows: at rest, with no search. */
    hasAllTypesRow: computed(() => step.value === 'rest' && !query.value),
    /** The count on the "All types" row. */
    allCount: computed(() => getTypes().length),
    showAll() {
      isAll.value = true
      openLabel.value = null
    },
    openGroup(label) {
      isAll.value = true
      openLabel.value = label
    },
    /** One step back: a group to the groups, the groups to rest. */
    back() {
      if (group.value) openLabel.value = null
      else isAll.value = false
    },
    reset() {
      isAll.value = false
      openLabel.value = null
    },
  }
}
