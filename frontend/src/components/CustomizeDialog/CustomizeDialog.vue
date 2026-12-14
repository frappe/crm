<!-- The Customize dialog: one part of a record page's fields (Details or Side panel) edited as the page draws it, with a right panel that is always there: Fields to add at rest, the selected field's, section's or column's properties otherwise. Nothing is stored until Save; closing with changes asks to discard them. It does not close on an outside click, and Esc clears the selection first. Alt+Arrow moves what is selected. -->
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
        <Dropdown :options="headerMenu">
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
            ref="area"
            class="min-w-0 flex-1 select-none overflow-y-auto"
            @click="editor.select.none()"
            @contextmenu="onAreaContext"
          >
            <CustomizeSkeleton v-if="!editor.loaded.value" :part="part" />
            <FormEditor
              v-else-if="isDetails"
              :editor="editor"
              :menus="menus"
              @context="onContext"
            />
            <SidePanelEditor
              v-else
              :editor="editor"
              :menus="menus"
              @context="onContext"
            />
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
            :canChange="editor.state.canChangeFields"
            @back="editor.select.none()"
            @change="(key, value) => (editor.selectedField.value[key] = value)"
          />
          <SectionProperties
            v-else-if="editor.selectedSection.value"
            :section="editor.selectedSection.value"
            :menu="menus.sectionMenu(editor.selectedSection.value)"
            :isDetails="isDetails"
            :focusLabel="Boolean(editor.selection.value?.focusLabel)"
            @back="editor.select.none()"
            @change="(key, value) => (editor.selectedSection.value[key] = value)"
            @columns="(count) => editor.setColumnCount(editor.selectedSection.value, count)"
            @remove="editor.removeSection(editor.selectedSection.value)"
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
          <NewFieldForm
            v-else-if="isCreating"
            :partLabel="partLabel"
            :fieldtypes="newFieldTypes"
            @back="isCreating = false"
            @create="createField"
          />
          <FieldsToAdd
            v-else
            :fields="editor.fieldsToAdd.value"
            :doctypeLabel="noun"
            :partLabel="partLabel"
            :rowMenu="menus.addRowMenu"
            :actions="createActions"
            :loading="!editor.loaded.value"
            @add="(fieldname) => editor.addField(fieldname)"
          />
        </aside>
      </div>
    </div>
  </Dialog>
</template>

<script setup>
import { editorFieldTypes } from '@/fieldKit/editorFieldTypes'
import { useEventListener } from '@vueuse/core'
import { useLinkTitles } from '@/data/linkTitles'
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
import { computed, nextTick, provide, ref, shallowRef, watch } from 'vue'
import ColumnProperties from './ColumnProperties.vue'
import CustomizeSkeleton from './CustomizeSkeleton.vue'
import { useEditorMenus } from './editorMenus'
import FieldProperties from './FieldProperties.vue'
import FieldsToAdd from './FieldsToAdd.vue'
import FormEditor from './FormEditor.vue'
import NewFieldForm from './NewFieldForm.vue'
import { CUSTOMIZE_RECORD } from './keys'
import SectionProperties from './SectionProperties.vue'
import SidePanelEditor from './SidePanelEditor.vue'
import { useLayoutEditor } from './useLayoutEditor'

const props = defineProps({
  doctype: { type: String, required: true },
  /** The record the dialog opened on: fields show its values. */
  docname: { type: String, required: true },
  doc: { type: Object, default: null },
  /** `Details` or `Side Panel`. */
  initialPart: { type: String, default: 'Details' },
  /** A section to select when the part opens, by name, as Arrange page's Edit fields… asks. */
  initialSection: { type: String, default: null },
})
const emit = defineEmits(['saved'])
const open = defineModel({ type: Boolean, default: false })

const PARTS = [
  { value: 'Details', label: __('Details'), icon: 'lucide-file-text' },
  { value: 'Side Panel', label: __('Side panel'), icon: 'lucide-panel-right' },
]
const NEW_FIELD_TYPES = ['Data', 'Select', 'Link', 'Date', 'Currency', 'Int', 'Check', 'Small Text']

const noun = getDoctypeNoun(props.doctype)
provide(CUSTOMIZE_RECORD, {
  get doc() {
    return props.doc
  },
  titles: useLinkTitles(props.doctype, props.docname),
})

const part = ref(props.initialPart)
const editor = shallowRef(useLayoutEditor(props.doctype, part.value))
const isDetails = computed(() => part.value === 'Details')
const partLabel = computed(() => PARTS.find((p) => p.value === part.value).label)
const menus = computed(() => useEditorMenus(editor.value, partLabel.value))
const isCreating = ref(false)
const createActions = computed(() => menus.value.createActions(startNewField))
const saving = ref(false)
const newFieldTypes = computed(() => {
  const allowed = editorFieldTypes(isDetails.value ? 'details' : 'sidePanel')
  return NEW_FIELD_TYPES.filter((type) => allowed.includes(type))
})

// Arrange page's Edit fields… opens on a section: select it and bring it into view
const root = ref(null)
const area = ref(null)
watch(
  () => editor.value.loaded.value,
  async (loaded) => {
    if (!loaded || !props.initialSection) return
    const section = editor.value.state.sections.find(
      (s) => s.name === props.initialSection,
    )
    if (!section) return
    editor.value.select.section(section)
    await nextTick()
    area.value
      ?.querySelectorAll('[data-section]')
      [editor.value.sectionIndex(section)]?.scrollIntoView({ block: 'start' })
  },
  { immediate: true },
)
watch(editor, () => (isCreating.value = false))

function openPart(value) {
  if (value === part.value) return
  whenDiscarded(() => {
    part.value = value
    editor.value = useLayoutEditor(props.doctype, value)
  })
}
const partOptions = computed(() =>
  PARTS.map((p) => ({
    label: p.label,
    icon: p.icon,
    selected: p.value === part.value,
    onClick: () => openPart(p.value),
  })),
)
const headerMenu = computed(() => [
  {
    label: __('Reset {0} to default', [partLabel.value]),
    icon: 'lucide-rotate-ccw',
    onClick: () => editor.value.reset(),
  },
])

// a right-click opens the target's menu and selects it; on empty space: New section, New field
const menuTarget = ref(null)
function onContext(event, kind, item) {
  event.customizeTarget = true
  menuTarget.value = { kind, item }
  if (kind === 'field') editor.value.select.field(item)
  else if (kind === 'column') editor.value.select.column(item.section, item.index)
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
  if (target?.kind === 'column')
    return m.columnMenu(target.item.section, target.item.index)
  return createActions.value
})
function startNewField() {
  editor.value.select.none()
  isCreating.value = true
}

function createField(draft) {
  editor.value.createField(draft)
  isCreating.value = false
}

// keys reach the dialog wherever focus is in it, even after the focused row went away;
// a menu or a confirm over it keeps its own keys
useEventListener(window, 'keydown', (event) => {
  const content = root.value?.closest('[role=dialog]')
  const isOurs = content?.contains(event.target) || event.target === document.body
  if (!isOurs || event.defaultPrevented) return
  if (event.key === 'Escape') {
    event.preventDefault()
    escape()
  } else if (event.altKey && event.key.startsWith('Arrow')) onAltArrow(event)
})

function onAltArrow(event) {
  if (event.target.closest?.('input, textarea, [contenteditable]')) return
  event.preventDefault()
  editor.value.stepSelection(event.key.slice(5).toLowerCase())
}

function escape() {
  if (editor.value.selection.value) editor.value.select.none()
  else if (isCreating.value) isCreating.value = false
  else close()
  root.value?.focus()
}

async function save() {
  saving.value = true
  try {
    await editor.value.save()
    toast.success(__('{0} saved', [partLabel.value]))
    emit('saved', part.value)
  } catch (error) {
    toast.error(error?.messages?.[0] || __('Could not save {0}', [partLabel.value]))
  } finally {
    saving.value = false
  }
}

function close() {
  whenDiscarded(() => (open.value = false))
}

function whenDiscarded(next) {
  if (!editor.value.isDirty.value) return next()
  dialog.confirm({
    title: __('Discard changes?'),
    message: __('Your changes to {0} are not saved.', [partLabel.value]),
    confirmLabel: __('Discard'),
    cancelLabel: __('Keep editing'),
    theme: 'red',
    onConfirm: next,
  })
}
</script>
