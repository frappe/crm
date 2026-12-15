<!-- The Customize dialog: one part of a doctype's layouts (parts.js: Details, Side panel, Quick entry, Required fields, a table's row, or a dialog record's Record dialog), picked in the title's grouped switcher and edited in CustomizeEditor, the editor the DocType page draws too. Nothing is stored until Save; closing with changes asks to discard them. It does not close on an outside click, and Esc clears the selection first. Alt+Arrow moves what is selected. -->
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
      <CustomizeEditor
        :doctype="doctype"
        :part="shownPart"
        :editor="editor"
        :isLoading="isLoading"
      />
    </div>
  </Dialog>
</template>

<script setup>
import { useLinkTitles } from '@/data/linkTitles'
import { isDialogRecord } from '@/pageFiles/views'
import { getDoctypeNoun } from '@/utils/doctypeRoutes'
import { Badge, Button, Dialog, Dropdown, dialog, toast } from 'frappe-ui'
import { computed, nextTick, provide, ref, shallowRef, watch } from 'vue'
import { useLayoutSaved } from './customizeDialog'
import CustomizeEditor from './CustomizeEditor.vue'
import { useEditorKeys } from './editorKeys'
import { getInitialSelection } from './initialSelection'
import { CUSTOMIZE_RECORD } from './keys'
import { getLayoutParts } from './layoutStore'
import { findPart, getPartGroups, rowPart } from './parts'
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
// a row part draws with its shared-layout line, so nothing moves in after it
const isLoading = computed(
  () =>
    !editor.value.loaded.value ||
    (part.value.type === 'Grid Row' && !layoutParts.data),
)
const partLabel = computed(() => shownPart.value.title)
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

// keys reach the dialog wherever focus is in it
useEditorKeys(root, () => editor.value, escape)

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
