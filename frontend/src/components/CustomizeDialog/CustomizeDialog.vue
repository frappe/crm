<!-- The Customize dialog: one part of a doctype's layouts (parts.js: Details, Side panel, Quick entry, Required fields, a table's row, or a dialog record's Record dialog) edited as it is drawn, picked in the title's grouped switcher, Quick entry and a Record dialog drawn inside their Create dialog's frame, with a right panel that is always there: Fields to add at rest, the selected field's, section's, column's or tab's properties otherwise. Nothing is stored until Save; closing with changes asks to discard them. It does not close on an outside click, and Esc clears the selection first. Alt+Arrow moves what is selected. -->
<template>
  <Dialog v-model:open="open" bare size="7xl" :dismissible="false">
    <div
      ref="root"
      tabindex="0"
      autofocus
      class="flex h-[min(720px,calc(100vh-7rem))] flex-col text-ink-gray-9 outline-none"
    >
      <header
        class="flex h-14 shrink-0 items-center gap-2 border-b border-outline-gray-1 pl-6 pr-3"
      >
        <Dialog.Title class="text-2xl-semibold text-ink-gray-6">
          {{ __('Customize {0}', [noun]) }}
        </Dialog.Title>
        <span class="text-2xl text-ink-gray-4">/</span>
        <Dropdown :options="partOptions">
          <Button
            variant="ghost"
            size="md"
            icon-right="lucide-chevron-down"
            :label="partLabel"
            class="-ml-1.5 !text-2xl-semibold"
          />
        </Dropdown>
        <span class="flex-1" />
        <Badge
          v-if="editor.isDirty.value"
          :label="__('Not saved')"
          variant="subtle"
          theme="amber"
        />
        <Dropdown align="end" :options="headerMenu">
          <Button
            variant="ghost"
            icon="lucide-ellipsis"
            :aria-label="__('More')"
          />
        </Dropdown>
        <Button
          variant="solid"
          :label="__('Save')"
          :disabled="!editor.isDirty.value"
          :loading="saving"
          @click="save"
        />
        <Button
          variant="ghost"
          icon="lucide-x"
          :aria-label="__('Close')"
          @click="close"
        />
      </header>
      <div class="flex min-h-0 flex-1">
        <ContextMenu :options="contextOptions">
          <div
            class="min-w-0 flex-1 select-none overflow-y-auto"
            @click="editor.select.none()"
            @contextmenu="onAreaContext"
          >
            <CreateDialogFrame :doctype="doctype" :isShown="isCreateForm">
              <CustomizeSkeleton
                v-if="isLoading"
                :part="shownPart"
                :width
                :class="isCreateForm && IN_FRAME"
              >
                <PartIntro :part="shownPart" />
              </CustomizeSkeleton>
              <FormEditor
                v-else-if="isForm"
                :editor="editor"
                :menus="menus"
                :picker="picker"
                :doctypeLabel="fieldsOwner"
                :width
                :class="isCreateForm && IN_FRAME"
                @context="onContext"
              >
                <PartIntro :part="shownPart" />
              </FormEditor>
              <SidePanelEditor
                v-else
                :editor="editor"
                :menus="menus"
                :picker="picker"
                :doctypeLabel="fieldsOwner"
                @context="onContext"
              />
            </CreateDialogFrame>
          </div>
        </ContextMenu>
        <aside
          :aria-label="__('Field panel')"
          class="w-[23rem] shrink-0 overflow-y-auto border-l border-outline-gray-1 pb-6 pl-5 pr-4 pt-1"
        >
          <FieldProperties
            v-if="editor.selectedField.value"
            :key="editor.selectedField.value.fieldname"
            :field="editor.selectedField.value"
            :menu="menus.fieldMenu(editor.selectedField.value.fieldname)"
            :fields="editor.state.fields"
            :canChange="editor.state.canChangeFields"
            :focusLabel="Boolean(editor.selection.value?.focusLabel)"
            :isSaveStopped="
              editor.stoppedAt.value === editor.selectedField.value.fieldname
            "
            @back="editor.select.none()"
            @change="(key, value, field) => (field[key] = value)"
            @allProperties="
              openProperties(editor.selectedField.value.fieldname)
            "
          />
          <SectionProperties
            v-else-if="editor.selectedSection.value"
            :section="editor.selectedSection.value"
            :menu="menus.sectionMenu(editor.selectedSection.value)"
            :fields="editor.state.fields"
            :isForm="isForm"
            @back="editor.select.none()"
            @change="(key, value, section) => (section[key] = value)"
            @columns="
              (count) =>
                editor.setColumnCount(editor.selectedSection.value, count)
            "
            @remove="editor.removeSection(editor.selectedSection.value)"
          />
          <TabProperties
            v-else-if="editor.tabs.selectedTab.value"
            :tab="editor.tabs.selectedTab.value"
            :menu="tabMenus.tabMenu(editor.tabs.selectedTab.value)"
            :isOnly="editor.state.tabs.length < 2"
            @back="editor.select.none()"
            @change="(key, value, tab) => (tab[key] = value)"
            @remove="tabMenus.removeTab(editor.tabs.selectedTab.value)"
          />
          <ColumnProperties
            v-else-if="editor.selectedColumn.value"
            :section="editor.selectedColumn.value.section"
            :index="editor.selectedColumn.value.index"
            :menu="
              menus.columnMenu(
                editor.selectedColumn.value.section,
                editor.selectedColumn.value.index,
              )
            "
            @back="editor.select.none()"
            @remove="
              editor.removeColumn(
                editor.selectedColumn.value.section,
                editor.selectedColumn.value.index,
              )
            "
          />
          <FieldsToAdd
            v-else
            ref="fieldsToAdd"
            :editor="editor"
            :doctypeLabel="fieldsOwner"
            :partLabel="partLabel"
            :rowMenu="menus.addRowMenu"
            :loading="isLoading"
          />
        </aside>
      </div>
    </div>
  </Dialog>
  <PropertiesDialog
    v-if="propertiesField"
    :key="propertiesField.fieldname"
    v-model="isPropertiesOpen"
    :field="propertiesField"
    :fields="editor.state.fields"
    :canChange="editor.state.canChangeFields"
    :part="editor.fieldPart.value"
    :changes="editor.fieldChanges.value[propertiesField.fieldname]"
    :isDirty="editor.isDirty.value"
    :isSaveStopped="editor.stoppedAt.value === propertiesField.fieldname"
    @change="(key, value, field) => (field[key] = value)"
  />
</template>

<script setup>
import { afterMenuCloses } from '@/components/GenericRecord/customize/menuFocus'
import { useEventListener } from '@vueuse/core'
import { useLinkTitles } from '@/data/linkTitles'
import { isDialogRecord } from '@/pageFiles/views'
import { getDoctypeNoun } from '@/utils/doctypeRoutes'
import {
  Badge,
  Button,
  ContextMenu,
  Dialog,
  Dropdown,
  dialog,
  toast,
} from 'frappe-ui'
import {
  computed,
  nextTick,
  provide,
  ref,
  shallowRef,
  useTemplateRef,
  watch,
} from 'vue'
import ColumnProperties from './ColumnProperties.vue'
import CreateDialogFrame from './CreateDialogFrame.vue'
import { useLayoutSaved } from './customizeDialog'
import CustomizeSkeleton from './CustomizeSkeleton.vue'
import { useEditorMenus } from './editorMenus'
import FieldProperties from './FieldProperties.vue'
import FieldsToAdd from './FieldsToAdd.vue'
import FormEditor from './FormEditor.vue'
import { getInitialSelection } from './initialSelection'
import { CREATE_ACTIONS, CUSTOMIZE_RECORD } from './keys'
import { getLayoutParts } from './layoutStore'
import PartIntro from './PartIntro.vue'
import PropertiesDialog from './PropertiesDialog.vue'
import { findPart, getPartGroups, isFormPart, rowPart } from './parts'
import SectionProperties from './SectionProperties.vue'
import SidePanelEditor from './SidePanelEditor.vue'
import { useAddField } from './useAddField'
import { useTabMenus } from './tabMenus'
import TabProperties from './TabProperties.vue'
import { useLayoutEditor } from './useLayoutEditor'

const props = defineProps({
  doctype: { type: String, required: true },
  /** The record the dialog opened on, if saved: fields show its values. */
  docname: { type: String, default: '' },
  doc: { type: Object, default: null },
  /** A part's key (parts.js); the doctype's first part when empty. */
  initialPart: { type: String, default: '' },
  /** For a row part: its Table field, `{ fieldname, label, doctype }`, until the parts load. */
  table: { type: Object, default: null },
  /** What the dialog opens on in its first part, selected and scrolled into view: `{ fieldname }` or `{ section }` (a section's name). */
  initialSelection: { type: Object, default: null },
})
const open = defineModel({ type: Boolean, default: false })
/** The part it shows, a parts.js key: the first, then each switch. */
const emit = defineEmits(['part'])

// the content width of the row dialog @framework/ui's grid opens: a frappe-ui
// Dialog of size 3xl (48rem) less its 1.5rem body padding on each side
const ROW_DIALOG_WIDTH = '45rem'

const noun = getDoctypeNoun(props.doctype)
const opensInDialog = isDialogRecord(props.doctype)
const layoutParts = getLayoutParts(props.doctype)

const part = shallowRef(getInitialPart())
watch(part, (shown) => emit('part', shown.key), { immediate: true })
const groups = computed(() =>
  getPartGroups({
    doctype: props.doctype,
    isDialogRecord: opensInDialog,
    tables: layoutParts.data?.tables,
    currentKey: part.value.key,
  }),
)
// a row part opened from a gear learns who shares it once the parts load
const shownPart = computed(
  () => findPart(groups.value, part.value.key) || part.value,
)
const editor = shallowRef(useLayoutEditor(part.value))
const isForm = computed(() => isFormPart(part.value))
const width = computed(() =>
  part.value.type === 'Grid Row' ? ROW_DIALOG_WIDTH : null,
)
// a row part draws with its shared-layout line, so nothing moves in after it
const isLoading = computed(
  () =>
    !editor.value.loaded.value ||
    (part.value.type === 'Grid Row' && !layoutParts.data),
)
const partLabel = computed(() => shownPart.value.title)
/** Whose fields the panel lists: the table's, for a row part. */
const fieldsOwner = computed(() =>
  part.value.type === 'Grid Row' ? shownPart.value.label : noun,
)
const picker = computed(() => useAddField(editor.value))
const menus = computed(() =>
  useEditorMenus(editor.value, partLabel.value, picker.value, openProperties),
)
// Quick entry and a Record dialog draw in a picture of the Create dialog they become
const isCreateForm = computed(() => part.value.type === 'Quick Entry')
const IN_FRAME = '!max-w-none !px-6 !pb-2 !pt-4'
const tabMenus = computed(() =>
  useTabMenus(editor.value, {
    partLabel: partLabel.value,
    doctypeLabel: fieldsOwner.value,
  }),
)
const createActions = computed(() => menus.value.createActions(startNewField))
provide(CREATE_ACTIONS, createActions)
const saving = ref(false)
const layoutSaved = useLayoutSaved()

// fields show the record's values; a row part's, its table's first row
provide(CUSTOMIZE_RECORD, {
  get doc() {
    const fieldname = shownPart.value.fieldname
    return fieldname ? props.doc?.[fieldname]?.[0] || null : props.doc
  },
  // a new record (a create form's) links nothing yet
  titles: props.docname ? useLinkTitles(props.doctype, props.docname) : null,
})

const root = ref(null)
const fieldsToAdd = useTemplateRef('fieldsToAdd')

function getInitialPart() {
  const key = props.initialPart || (opensInDialog ? 'Quick Entry' : 'Details')
  if (props.table?.doctype && key.startsWith('Grid Row'))
    return rowPart(props.doctype, props.table)
  const own = getPartGroups({
    doctype: props.doctype,
    isDialogRecord: opensInDialog,
  })
  return findPart(own, key) || own[0].parts[0]
}

function openPart(next) {
  if (next.key === part.value.key) return
  whenDiscarded(() => {
    // the last right-click's target belongs to the part being left
    menuTarget.value = null
    part.value = next
    editor.value = useLayoutEditor(next)
  })
}
const partOptions = computed(() =>
  groups.value.map((group) => ({
    group: group.group,
    hideLabel: group.hideLabel,
    options: group.parts.map((item) => ({
      label: item.label,
      icon: item.icon,
      selected: item.key === part.value.key,
      onClick: () => openPart(item),
    })),
  })),
)
const headerMenu = computed(() => [
  {
    label: __('Reset {0} to default', [partLabel.value]),
    icon: 'lucide-rotate-ccw',
    onClick: () => editor.value.reset(),
  },
])

// All properties of one field, over this dialog; it stays mounted while it closes
const propertiesFor = ref(null)
const isPropertiesOpen = ref(false)
const propertiesField = computed(
  () => propertiesFor.value && editor.value.state.fields[propertiesFor.value],
)
function openProperties(fieldname) {
  propertiesFor.value = fieldname
  isPropertiesOpen.value = true
}

// a right-click opens the target's menu and selects it; on empty space: New section, New field
const menuTarget = ref(null)
function onContext(event, kind, item) {
  event.customizeTarget = true
  menuTarget.value = { kind, item }
  if (kind === 'field') editor.value.select.field(item)
  else if (kind === 'tab') editor.value.tabs.select(item)
  else if (kind === 'column')
    editor.value.select.column(item.section, item.index)
  else editor.value.select.section(item)
}
function onAreaContext(event) {
  if (!event.customizeTarget) menuTarget.value = null
}
const contextOptions = computed(() => {
  const target = menuTarget.value
  const m = menus.value
  if (target?.kind === 'field') return m.fieldMenu(target.item)
  if (target?.kind === 'section') return m.sectionMenu(target.item)
  if (target?.kind === 'tab') return tabMenus.value.tabMenu(target.item)
  if (target?.kind === 'column')
    return m.columnMenu(target.item.section, target.item.index)
  return createActions.value.map((action) => ({
    ...action,
    onClick: () => afterMenuCloses(action.onClick),
  }))
})
// New field from a menu: the panel at rest, its field types in view
async function startNewField() {
  editor.value.select.none()
  await nextTick()
  fieldsToAdd.value?.showTypes()
}

// the field or section it opened on is selected once the first part loads
let isSelectionPending = Boolean(props.initialSelection)
watch(
  () => editor.value.loaded.value,
  (loaded) => {
    if (!loaded || !isSelectionPending) return
    isSelectionPending = false
    selectInitial(props.initialSelection)
  },
  { immediate: true },
)

async function selectInitial(selection) {
  const { state, select } = editor.value
  const target = getInitialSelection(state, selection)
  if (!target) return
  if (target.fieldname) select.field(target.fieldname)
  else select.section(target.section)
  await nextTick()
  root.value
    ?.querySelector(target.selector)
    ?.scrollIntoView({ block: 'center', behavior: 'instant' })
}

// keys reach the dialog wherever focus is in it, even after the focused row went away;
// a menu or a confirm over it keeps its own keys
useEventListener(window, 'keydown', (event) => {
  const content = root.value?.closest('[role=dialog]')
  const isOurs =
    content?.contains(event.target) || event.target === document.body
  if (!isOurs || event.defaultPrevented) return
  if (event.key === 'Escape') {
    // an open list (Links to, Type) or a layer over the dialog (a condition's editor) takes this Esc for itself,
    // also when focus fell to the page as a list in it closed
    if (event.target.getAttribute?.('aria-expanded') === 'true') return
    if (getTopLayer() !== content) return
    event.preventDefault()
    escape()
  } else if (event.altKey && event.key.startsWith('Arrow')) onAltArrow(event)
})

// reka marks every dismissable layer (dialog, popover, list) and portals each new one after the last
function getTopLayer() {
  const layers = document.querySelectorAll('[data-dismissable-layer]')
  return layers[layers.length - 1]
}

function onAltArrow(event) {
  if (event.target.closest?.('input, textarea, [contenteditable]')) return
  event.preventDefault()
  editor.value.stepSelection(event.key.slice(5).toLowerCase())
}

function escape() {
  if (editor.value.selection.value) editor.value.select.none()
  else close()
  root.value?.focus()
}

async function save() {
  // Save stops at the first field missing its type's setting; its panel says why
  const unfinished = editor.value.unfinishedField.value
  editor.value.stoppedAt.value = unfinished?.fieldname ?? null
  if (unfinished) {
    editor.value.select.field(unfinished.fieldname)
    return
  }
  saving.value = true
  try {
    await editor.value.save()
    toast.success(__('{0} saved', [partLabel.value]))
    layoutSaved.emit({ doctype: props.doctype, part: part.value })
  } catch (error) {
    toast.error(
      error?.messages?.[0] || __('Could not save {0}', [partLabel.value]),
    )
  } finally {
    saving.value = false
  }
}

function close() {
  whenDiscarded(() => (open.value = false))
}

/** Its address went (Back): it closes, or with changes asks first; Keep editing calls `onKeep(partKey)`. */
function leave(onKeep) {
  whenDiscarded(
    () => (open.value = false),
    () => onKeep(part.value.key),
  )
}
defineExpose({ leave })

function whenDiscarded(next, onKeep = null) {
  if (!editor.value.isDirty.value) return next()
  dialog.confirm({
    title: __('Discard changes?'),
    message: __('Your changes to {0} are not saved.', [partLabel.value]),
    confirmLabel: __('Discard'),
    cancelLabel: __('Keep editing'),
    theme: 'red',
    onConfirm: next,
    onCancel: onKeep,
  })
}
</script>
