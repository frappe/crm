import { editorFieldTypes } from '@/fieldKit/editorFieldTypes'
import { computed, reactive, ref, watch } from 'vue'
import * as moves from './layoutMoves'
import {
  createLayoutResource,
  getDefaultLayout,
  resetLayout,
  saveLayout,
} from './layoutStore'

// the field-wide properties the dialog edits, as the API names them
export const FIELD_PROPERTIES = [
  'label',
  'reqd',
  'read_only',
  'default',
  'description',
  'depends_on',
  'mandatory_depends_on',
  'read_only_depends_on',
]

/**
 * One part of the Customize dialog (`Details` or `Side Panel`) being edited:
 * its sections, its fields' properties, the fields made here, what is
 * selected, and Save. Nothing is stored until `save()`.
 */
export function useLayoutEditor(doctype, part) {
  const resource = createLayoutResource(doctype, part)
  const state = reactive({
    sections: [],
    tabs: [],
    fields: {},
    newFields: [],
    isReset: false,
    canChangeFields: false,
  })
  const loaded = ref(null)
  const selection = ref(null)
  let newFieldCount = 0

  function load(data) {
    loaded.value = data
    state.sections = JSON.parse(JSON.stringify(data.sections))
    state.tabs = data.tabs
    state.fields = Object.fromEntries(
      data.fields.map((field) => [field.fieldname, { ...field }]),
    )
    state.newFields = []
    state.isReset = false
    state.canChangeFields = data.can_change_fields
    selection.value = null
  }
  const fieldChanges = computed(() => {
    const changes = {}
    for (const field of loaded.value?.fields || []) {
      const edited = state.fields[field.fieldname]
      const changed = FIELD_PROPERTIES.filter(
        (key) => (edited[key] ?? '') !== (field[key] ?? ''),
      )
      if (changed.length)
        changes[field.fieldname] = Object.fromEntries(
          changed.map((key) => [key, edited[key]]),
        )
    }
    return changes
  })
  const isLayoutChanged = computed(
    () =>
      state.isReset ||
      JSON.stringify(state.sections) !== JSON.stringify(loaded.value?.sections),
  )
  const isDirty = computed(
    () =>
      Boolean(loaded.value) &&
      (isLayoutChanged.value ||
        state.newFields.length > 0 ||
        Object.keys(fieldChanges.value).length > 0),
  )

  // a cached layout draws at once; its refresh replaces it only while nothing changed
  watch(
    () => resource.data,
    (data) => data && (!loaded.value || !isDirty.value) && load(data),
    { immediate: true },
  )

  const placed = computed(() => new Set(moves.placedFieldnames(state.sections)))
  const fieldtypes = editorFieldTypes(
    part === 'Details' ? 'details' : 'sidePanel',
  )
  /** Fields this part does not place yet, by label: the right panel's "Fields to add". */
  const fieldsToAdd = computed(() =>
    Object.values(state.fields)
      .filter(
        (field) =>
          !placed.value.has(field.fieldname) &&
          !field.hidden &&
          fieldtypes.includes(field.fieldtype),
      )
      .sort((a, b) => (a.label || '').localeCompare(b.label || '')),
  )

  const selectedField = computed(() =>
    selection.value?.kind === 'field'
      ? state.fields[selection.value.fieldname]
      : null,
  )
  const selectedSection = computed(() =>
    selection.value?.kind === 'section'
      ? state.sections.find((s) => s.name === selection.value.name)
      : null,
  )
  const selectedColumn = computed(() => {
    if (selection.value?.kind !== 'column') return null
    const section = state.sections.find(
      (s) => s.name === selection.value.section,
    )
    const index = section?.columns.findIndex(
      (column) => column.name === selection.value.name,
    )
    return section && index >= 0 ? { section, index } : null
  })

  const select = {
    none: () => (selection.value = null),
    field: (fieldname) => (selection.value = { kind: 'field', fieldname }),
    section: (section, focusLabel = false) =>
      (selection.value = { kind: 'section', name: section.name, focusLabel }),
    column: (section, index) =>
      (selection.value = {
        kind: 'column',
        section: section.name,
        name: section.columns[index].name,
      }),
  }

  const sectionIndex = (section) => state.sections.indexOf(section)

  function addField(fieldname, section = state.sections[0]) {
    if (!section) {
      moves.addSection(state.sections, null, {
        label: '',
        columns: 1,
      })
      section = state.sections[0]
    }
    moves.addField(state.sections, fieldname, sectionIndex(section))
    select.field(fieldname)
  }

  function removeField(fieldname) {
    moves.removeField(state.sections, fieldname)
    select.none()
  }

  /** Makes a field here; it becomes a Custom Field on Save. */
  function createField(draft) {
    const key = `new:${++newFieldCount}`
    const field = {
      fieldname: key,
      label: draft.label,
      fieldtype: draft.fieldtype,
      options: draft.options || '',
      hidden: 0,
      is_custom_field: true,
      is_new: true,
      ...Object.fromEntries(
        FIELD_PROPERTIES.filter((k) => k !== 'label').map((k) => [k, '']),
      ),
      reqd: 0,
      read_only: 0,
    }
    state.fields[key] = field
    state.newFields.push(key)
    addField(key)
  }

  function addSection(afterSection) {
    const index = moves.addSection(
      state.sections,
      afterSection ? sectionIndex(afterSection) : null,
      { label: __('New section'), columns: part === 'Details' ? 2 : 1 },
    )
    select.section(state.sections[index], true)
  }

  /** Puts the sections in the order of `names`, as a drag leaves them. */
  function orderSections(names) {
    state.sections = names.map((name) =>
      state.sections.find((section) => section.name === name),
    )
  }

  function removeSection(section) {
    moves.removeSection(state.sections, sectionIndex(section))
    select.none()
  }

  function moveSection(section, by) {
    moves.moveSection(state.sections, sectionIndex(section), by)
  }

  function setColumnCount(section, count) {
    moves.setColumnCount(section, count)
    if (selectedColumn.value?.section === section) select.section(section)
  }

  function addColumn(section) {
    if (moves.addColumn(section))
      select.column(section, section.columns.length - 1)
  }

  function moveColumn(section, index, by) {
    select.column(section, moves.moveColumn(section, index, by))
  }

  function removeColumn(section, index) {
    if (moves.removeColumn(section, index)) select.section(section)
  }

  /** Alt+Arrow: moves what is selected one step, by the rules of its menu. */
  function stepSelection(direction) {
    const by = direction === 'up' || direction === 'left' ? -1 : 1
    const vertical = direction === 'up' || direction === 'down'
    if (selectedField.value)
      moves.stepField(state.sections, selectedField.value.fieldname, direction)
    else if (selectedColumn.value && !vertical)
      moveColumn(selectedColumn.value.section, selectedColumn.value.index, by)
    else if (selectedSection.value && vertical)
      moveSection(selectedSection.value, by)
  }

  // the default layout Reset put in the editor; Save then removes the saved one
  let defaultSections = null

  /** Puts the part's default layout in the editor; nothing is stored until Save. */
  async function reset() {
    const data = await getDefaultLayout(doctype, part)
    state.sections = data.sections
    state.tabs = data.tabs
    state.isReset = true
    defaultSections = JSON.stringify(data.sections)
    select.none()
  }

  async function save() {
    const isResetOnly =
      state.isReset && JSON.stringify(state.sections) === defaultSections
    const fields = fieldChanges.value
    const newFields = state.newFields.map((key) => ({
      key,
      ...pick(state.fields[key], ['fieldtype', 'options', ...FIELD_PROPERTIES]),
    }))
    let saved = isResetOnly ? await resetLayout(doctype, part) : null
    if (!isResetOnly || Object.keys(fields).length)
      saved = await saveLayout({
        doctype,
        part,
        sections: isResetOnly ? null : state.sections,
        tabs: state.tabs,
        fields,
        newFields,
      })
    resource.setData(saved)
    load(saved)
    return saved
  }

  return {
    part,
    resource,
    state,
    loaded,
    isDirty,
    selection,
    selectedField,
    selectedSection,
    selectedColumn,
    fieldsToAdd,
    select,
    sectionIndex,
    addField,
    removeField,
    createField,
    addSection,
    removeSection,
    orderSections,
    moveSection,
    setColumnCount,
    addColumn,
    moveColumn,
    removeColumn,
    stepField: (fieldname, direction) =>
      moves.stepField(state.sections, fieldname, direction),
    canStepField: (fieldname, direction) =>
      moves.canStepField(state.sections, fieldname, direction),
    moveFieldToSection: (fieldname, section) =>
      moves.moveFieldToSection(
        state.sections,
        fieldname,
        sectionIndex(section),
      ),
    stepSelection,
    reset,
    save,
  }
}

function pick(object, keys) {
  return Object.fromEntries(keys.map((key) => [key, object[key]]))
}
