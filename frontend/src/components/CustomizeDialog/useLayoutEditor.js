import { editorFieldTypes } from '@/fieldKit/editorFieldTypes'
import { computed, reactive, ref, watch } from 'vue'
import { insertFieldAt } from './addFieldSpot'
import { NEW_FIELD_TYPES, typeOf } from './fieldTypes'
import * as moves from './layoutMoves'
import { isFormPart } from './parts'
import { moveSectionInTab } from './tabMoves'
import { getMissingSetting } from './typeSettings'
import { useLayoutTabs } from './useLayoutTabs'
import {
  createLayoutResource,
  getDefaultLayout,
  renameField,
  resetLayout,
  saveLayout,
} from './layoutStore'

// the field-wide properties the dialog edits, as the API names them; the
// More group's come only where the site's Frappe has them (get_form_layout)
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
export const MORE_PROPERTIES = [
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
  'button_color',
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
// what Save sends of an existing field: its properties, and its type and options from More
const CHANGEABLE = [
  ...FIELD_PROPERTIES,
  ...MORE_PROPERTIES,
  'fieldtype',
  'options',
]

/**
 * One part of the Customize dialog (see parts.js) being edited: its sections,
 * its fields' properties, the fields made here, what is selected, and Save.
 * Nothing is stored until `save()`. Every part but Side Panel is a form part:
 * it edits as Details does.
 */
export function useLayoutEditor(part) {
  const isForm = isFormPart(part)
  /** The DocType page's Design mode: the DocType itself, its fields renamed on Save. */
  const isDesign = part.mode === 'Design'
  const resource = createLayoutResource(part)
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
  const newSection = () => ({
    label: __('New section'),
    columns: isForm ? 2 : 1,
  })
  const tabs = useLayoutTabs(state, selection, newSection)
  let newFieldCount = 0

  function load(data) {
    // a built-in block (Inbox Panel) has no columns or tab: an empty list and
    // the panel's one tab keep every move over sections working
    for (const section of data.sections)
      if (section.block) Object.assign(section, { columns: [], tab: '' })
    loaded.value = data
    state.sections = JSON.parse(JSON.stringify(data.sections))
    state.tabs = JSON.parse(JSON.stringify(data.tabs))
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
      const changed = CHANGEABLE.filter(
        (key) => key in field && (edited[key] ?? '') !== (field[key] ?? ''),
      )
      if (changed.length)
        changes[field.fieldname] = Object.fromEntries(
          changed.map((key) => [key, edited[key]]),
        )
    }
    return changes
  })
  /** `[[fieldname, new fieldname]]`: the fields given a new name (Design), renamed on Save. */
  const renames = computed(() =>
    (loaded.value?.fields || [])
      .map((field) => [
        field.fieldname,
        state.fields[field.fieldname]?.new_fieldname?.trim(),
      ])
      .filter(([fieldname, next]) => next && next !== fieldname),
  )
  /** What the More group offers for this part's fields: a table row's, or a submittable record's. */
  const fieldPart = computed(() => ({
    isRow: part.type === 'Grid Row',
    isSubmittable: Boolean(loaded.value?.is_submittable),
    fieldtypes,
  }))
  const isLayoutChanged = computed(
    () =>
      state.isReset ||
      layoutKey(state) !==
        layoutKey(loaded.value || { tabs: [], sections: [] }),
  )
  const isDirty = computed(
    () =>
      Boolean(loaded.value) &&
      (isLayoutChanged.value ||
        state.newFields.length > 0 ||
        renames.value.length > 0 ||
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
    {
      'Side Panel': 'sidePanel',
      'Inbox Panel': 'sidePanel',
      'Grid Row': 'gridRow',
    }[part.type] || 'details',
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

  // an unsaved new field that leaves the layout is gone: Save never made it
  watch(placed, (names) => {
    state.newFields = state.newFields.filter((key) => {
      if (names.has(key)) return true
      delete state.fields[key]
      return false
    })
  })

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
    field: (fieldname) => {
      aim(sectionOf(fieldname))
      tabs.reveal(sectionOf(fieldname))
      selection.value = { kind: 'field', fieldname }
    },
    section: (section) => {
      aim(section)
      tabs.reveal(section)
      selection.value = { kind: 'section', name: section.name }
    },
    column: (section, index) => {
      aim(section)
      tabs.reveal(section)
      selection.value = {
        kind: 'column',
        section: section.name,
        name: section.columns[index].name,
      }
    },
  }

  const sectionIndex = (section) => state.sections.indexOf(section)
  const sectionOf = (fieldname) =>
    state.sections[moves.findField(state.sections, fieldname)?.sectionIndex]
  // a field steps up and down through its own tab's sections only
  const fieldSiblings = (fieldname) => {
    const section = sectionOf(fieldname)
    return section ? tabs.siblingsOf(section) : []
  }

  // where a click in the panel lands a field: the end (getEndColumn) of the
  // open tab's section last selected or changed, else its first section
  const targetName = ref(null)
  const fieldSections = computed(() =>
    tabs.shown.value.filter((section) => !section.block),
  )
  const targetSection = computed(
    () =>
      fieldSections.value.find(
        (section) => section.name === targetName.value,
      ) || fieldSections.value[0],
  )
  const aim = (section) => section && (targetName.value = section.name)
  /** A panel row is hovered: the editing area shows where a click lands it. */
  const isPreviewing = ref(false)
  /** The field just added, lit for a moment. */
  const justAdded = ref(null)
  let justAddedTimer = null
  function flash(fieldname) {
    justAdded.value = fieldname
    clearTimeout(justAddedTimer)
    justAddedTimer = setTimeout(() => (justAdded.value = null), 1000)
  }

  function ensureSection() {
    if (fieldSections.value.length) return
    moves.addSection(state.sections, null, {
      label: '',
      columns: 1,
      tab: tabs.openTab.value?.name,
    })
  }

  /** Adds a field at the end of `section` (getEndColumn), or at `spot` (addFieldSpot.js) in it. */
  function addField(fieldname, section = targetSection.value, spot = null) {
    ensureSection()
    section ||= fieldSections.value[0]
    if (spot) insertFieldAt(spot, fieldname)
    else moves.appendField(state.sections, fieldname, sectionIndex(section))
    aim(section)
    select.field(fieldname)
    flash(fieldname)
  }

  function removeField(fieldname) {
    moves.removeField(state.sections, fieldname)
    select.none()
  }

  /**
   * A field deleted for everyone leaves the editor and what it loaded, so the
   * other unsaved changes stay as they are; with none, the part loads again.
   */
  function forgetField(fieldname) {
    const sections = JSON.parse(JSON.stringify(loaded.value.sections))
    moves.removeField(sections, fieldname)
    loaded.value = {
      ...loaded.value,
      sections,
      fields: loaded.value.fields.filter(
        (field) => field.fieldname !== fieldname,
      ),
    }
    moves.removeField(state.sections, fieldname)
    delete state.fields[fieldname]
    if (selection.value?.fieldname === fieldname) select.none()
    resource.reload()
  }

  // Frappe takes no attachment gallery in quick entry
  const newFieldTypes = NEW_FIELD_TYPES.filter(
    (name) =>
      fieldtypes.includes(typeOf(name).fieldtype) &&
      !(part.type === 'Quick Entry' && name === 'Attachment Gallery'),
  )

  /** Makes a field of type `name` (not placed); it becomes a Custom Field on Save. */
  function makeField(name) {
    const key = `new:${++newFieldCount}`
    const labels = new Set(Object.values(state.fields).map((f) => f.label))
    let label = __('New field')
    for (let n = 2; labels.has(label); n++) label = __('New field {0}', [n])
    // the More group's rows are the ones this site's fields have
    const more = MORE_PROPERTIES.filter(
      (k) => k in (loaded.value?.fields[0] ?? {}),
    )
    state.fields[key] = {
      fieldname: key,
      ...typeOf(name),
      hidden: 0,
      is_custom_field: true,
      is_new: true,
      ...Object.fromEntries([...FIELD_PROPERTIES, ...more].map((k) => [k, ''])),
      label,
      reqd: 0,
      read_only: 0,
      optionRows: [],
      startsEmpty: true,
      linksTo: '',
    }
    state.newFields.push(key)
    return key
  }

  /** New field of type `name` at the landing spot (or `spot`), selected with its Label to type over. */
  function createField(name, spot = null) {
    const key = makeField(name)
    addField(key, spot?.section, spot)
    selection.value = { kind: 'field', fieldname: key, focusLabel: true }
  }

  /**
   * A column's fields as a drag left them: a type dragged in from the panel
   * (`type:<name>`) becomes a new field there, selected.
   */
  function placeDropped(names, section) {
    aim(section)
    return names.map((name) => {
      if (!name.startsWith('type:')) return name
      const key = makeField(name.slice(5))
      selection.value = { kind: 'field', fieldname: key, focusLabel: true }
      flash(key)
      return key
    })
  }

  /** The section whose name is edited in place. */
  const renaming = ref(null)
  const rename = {
    start: (section) => (renaming.value = section.name),
    save: (section, label) => {
      section.label = label
      renaming.value = null
    },
    cancel: () => (renaming.value = null),
  }

  // without `afterSection`, after the open tab's last section
  function addSection(afterSection) {
    const after = afterSection || tabs.shown.value.at(-1)
    const index = moves.addSection(
      state.sections,
      after ? sectionIndex(after) : null,
      { ...newSection(), tab: tabs.openTab.value?.name },
    )
    select.section(state.sections[index])
    rename.start(state.sections[index])
  }

  /** Puts the sections, every tab's, in the order of `names`, as a drag leaves them. */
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
    moveSectionInTab(state.sections, section, by)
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
    if (tabs.selectedTab.value && !vertical)
      tabs.move(tabs.selectedTab.value, by)
    else if (selectedField.value)
      moves.stepField(
        fieldSiblings(selectedField.value.fieldname),
        selectedField.value.fieldname,
        direction,
      )
    else if (selectedColumn.value && !vertical)
      moveColumn(selectedColumn.value.section, selectedColumn.value.index, by)
    else if (selectedSection.value && vertical)
      moveSection(selectedSection.value, by)
  }

  // the default layout Reset put in the editor; Save then removes the saved one
  let defaultLayout = null

  /** Puts the part's default layout in the editor; nothing is stored until Save. */
  async function reset() {
    const data = await getDefaultLayout(part)
    state.sections = data.sections
    state.tabs = data.tabs
    state.isReset = true
    defaultLayout = layoutKey(data)
    select.none()
  }

  /** The first field Save cannot store yet: one missing its type's setting (typeSettings.js), new ones first. */
  const unfinishedField = computed(() =>
    [
      ...state.newFields.map((key) => state.fields[key]),
      ...Object.values(state.fields),
    ].find((field) => getMissingSetting(field)),
  )
  /** The field Save last stopped at; its panel says why. */
  const stoppedAt = ref(null)

  async function save() {
    const renamed = await saveRenames()
    if (renamed.length) renameFields(renamed)
    const isResetOnly = state.isReset && layoutKey(state) === defaultLayout
    const fields = fieldChanges.value
    const newFields = state.newFields.map((key) => ({
      key,
      ...pick(state.fields[key], [
        'fieldtype',
        ...FIELD_PROPERTIES,
        ...MORE_PROPERTIES.filter((k) => k in state.fields[key]),
      ]),
      options: getOptions(state.fields[key]),
    }))
    // Design writes the app's layouts.json only when the layout itself changed
    const keepsLayout =
      isResetOnly || (isDesign && !isLayoutChanged.value && !newFields.length)
    const hasChanges =
      !keepsLayout || Object.keys(fields).length || newFields.length
    let saved = isResetOnly ? await resetLayout(part) : null
    if (hasChanges)
      saved = await saveLayout(part, {
        sections: keepsLayout ? null : state.sections,
        tabs: state.tabs,
        fields,
        newFields,
      })
    saved ||= (await resource.reload()) || resource.data
    resource.setData(saved)
    load(saved)
    return { ...saved, renamed, written: mergeWritten(renamed, saved.written) }
  }

  // each rename is stored at once, in order; one the server refuses stops Save
  async function saveRenames() {
    const done = []
    for (const [fieldname, next] of renames.value)
      done.push(await renameField(part, fieldname, next))
    return done
  }

  /** Puts renamed fields under their new name, in what the editor loaded and in its draft. */
  function renameFields(renamed) {
    for (const { fieldname, new_fieldname: next } of renamed) {
      const field = state.fields[fieldname]
      if (!field || !loaded.value) continue
      loaded.value = renameInLayout(loaded.value, fieldname, next)
      delete state.fields[fieldname]
      state.fields[next] = { ...field, fieldname: next, new_fieldname: '' }
      moves.renameField(state.sections, fieldname, next)
      if (selection.value?.fieldname === fieldname)
        selection.value = { ...selection.value, fieldname: next }
    }
  }

  return {
    part,
    isDesign,
    renames,
    renameFields,
    fieldPart,
    isForm,
    resource,
    state,
    loaded,
    isDirty,
    fieldChanges,
    selection,
    selectedField,
    selectedSection,
    selectedColumn,
    fieldsToAdd,
    newFieldTypes,
    targetSection,
    isPreviewing,
    preview: (isOn) => (isPreviewing.value = isOn),
    justAdded,
    renaming,
    rename,
    tabs,
    unfinishedField,
    stoppedAt,
    placeDropped,
    select,
    addField,
    removeField,
    forgetField,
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
      moves.stepField(fieldSiblings(fieldname), fieldname, direction),
    canStepField: (fieldname, direction) =>
      moves.canStepField(fieldSiblings(fieldname), fieldname, direction),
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

// Frappe gives a new record a Select's first option unless the options start with a blank line
function getOptions(field) {
  if (field.fieldtype === 'Link') return field.linksTo
  if (field.fieldtype !== 'Select') return field.options || ''
  const options = field.optionRows.map((o) => o.trim()).filter(Boolean)
  return (field.startsEmpty ? ['', ...options] : options).join('\n')
}

// a loaded layout with one field under its new name
function renameInLayout(data, fieldname, next) {
  const sections = JSON.parse(JSON.stringify(data.sections))
  moves.renameField(sections, fieldname, next)
  return {
    ...data,
    sections,
    fields: data.fields.map((field) =>
      field.fieldname === fieldname ? { ...field, fieldname: next } : field,
    ),
  }
}

// the files a save wrote: the renames' first, each once
function mergeWritten(renamed, written = []) {
  return [
    ...new Set([...renamed.flatMap((each) => each.written || []), ...written]),
  ]
}

// what Save stores of the layout, to compare
function layoutKey({ tabs, sections }) {
  return JSON.stringify([tabs, sections])
}

function pick(object, keys) {
  return Object.fromEntries(keys.map((key) => [key, object[key]]))
}
