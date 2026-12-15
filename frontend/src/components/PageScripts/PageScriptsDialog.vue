<template>
  <!-- one width and a fixed top edge, so going to a script and back does not move the dialog;
    the edge sits high, as the editor is tall -->
  <Dialog v-model:open="open" size="3xl" paddingTop="6vh">
    <template #title>
      <div class="flex min-w-0 items-center gap-2">
        <Button
          v-if="editing"
          variant="ghost"
          icon="lucide-arrow-left"
          class="-ml-2 shrink-0"
          :aria-label="__('Back to all scripts')"
          @click="leaveEditor"
        />
        <h3 class="truncate text-2xl-semibold text-ink-gray-9">
          {{ title }}
        </h3>
      </div>
    </template>
    <template #default>
      <PageScriptEditor
        v-if="editing"
        ref="editorRef"
        :key="editing.key"
        :doctype="doctype"
        :noun="noun"
        :row="editing.row"
        :builtIn="editing.builtIn"
        :askFlowFirst="editing.askFlowFirst"
        :paletteSave="editing.paletteSave"
        @saved="onSaved"
        @duplicate="startCopy"
        @back="leaveEditor"
      />
      <PageScriptsList
        v-else
        :noun="noun"
        :rows="rows"
        :loading="!scripts.data && scripts.loading"
        :loadErrors="loadErrors"
        :hasRecordFile="Boolean(recordSource)"
        :changed="changed"
        :orderSaved="Boolean(lastOrder)"
        @undo="undoOrder"
        @open="openRow"
        @new="startNew"
        @new-with-flow="startNew({ askFlowFirst: true })"
        @toggle="toggle"
        @reorder="reorder"
        @move="(row, to) => reorder(moveName(names, row.name, to))"
        @duplicate="startCopy"
        @delete="confirmDelete"
        @view-file="viewFile"
      />
    </template>
  </Dialog>
</template>

<script setup>
import { loadAskFlowAvailability } from '@/components/FlowChat/askFlow'
import PageScriptEditor from '@/components/PageScripts/PageScriptEditor.vue'
import PageScriptsList from '@/components/PageScripts/PageScriptsList.vue'
import {
  paletteSaveToOpen,
  takeSaveToOpen,
} from '@/components/PageScripts/paletteSave'
import {
  NEW_SCRIPT,
  getCopyName,
  getSessionChanges,
  getLoadError,
  getRecordSourceLoader,
  moveName,
  withPriorities,
} from '@/components/PageScripts/pageScripts'
import { getDoctypeNoun } from '@/utils/doctypeRoutes'
import { Button, Dialog, call, createResource, dialog, toast } from 'frappe-ui'
import { computed, ref, shallowRef, watch } from 'vue'

const props = defineProps({
  doctype: { type: String, required: true },
  /** A script's name: the dialog opens on it, as from an Arrange page notice. */
  initialScript: { type: String, default: null },
})
const shown = defineModel({ type: Boolean, default: false })

const noun = getDoctypeNoun(props.doctype)
// "Write with Flow" and the editor's Ask Flow row show only when Flow is on for the user
loadAskFlowAvailability()
const recordSource = getRecordSourceLoader(props.doctype)

// the editor step: { key, row, builtIn, askFlowFirst, paletteSave }
const editing = shallowRef(null)
const editorRef = ref(null)
let editorKey = 0

// cached, so a second open draws at once and refreshes behind
const scripts = createResource({
  url: 'crm.api.customize.get_scripts',
  method: 'GET',
  cache: ['Page scripts', props.doctype],
  params: { doctype: props.doctype, view: 'Form', with_script: true },
})
const rows = ref([])
watch(
  () => scripts.data,
  (data) => (rows.value = data ? [...data] : []),
  { immediate: true },
)
const names = computed(() => rows.value.map((row) => row.name))
const loadErrors = shallowRef({})
// a change runs on the page only after a reload: its scripts ran when it opened
const session = getSessionChanges(props.doctype)
const changed = computed({
  get: () => session.changed,
  set: (value) => (session.changed = value),
})

watch(
  shown,
  (isShown) => {
    if (!isShown) return
    editing.value = null
    const loading = scripts.reload()
    if (props.initialScript) openNamed(props.initialScript, loading)
    else openPaletteSave(loading)
  },
  { immediate: true },
)
watch(paletteSaveToOpen, () => shown.value && openPaletteSave())
watch(rows, () => {
  loadErrors.value = Object.fromEntries(
    rows.value
      .filter((row) => !session.saved.includes(row.name))
      .map((row) => [row.name, getLoadError(row.name)])
      .filter(([, error]) => error),
  )
})

const title = computed(() => {
  if (!editing.value) return __('{0} page scripts', [noun])
  if (editing.value.builtIn) return __("CRM's own {0} page", [noun])
  return editing.value.row.name || __('New script')
})

function edit(
  row,
  builtIn = false,
  { askFlowFirst = false, paletteSave = null } = {},
) {
  editing.value = { key: ++editorKey, row, builtIn, askFlowFirst, paletteSave }
}

// A save Flow waits on in the palette opens on its script, as Flow's draft: from the
// cached rows at once, else once `loading` (the open's reload) brings them.
async function openPaletteSave(loading = null) {
  const sent = takeSaveToOpen(props.doctype)
  if (!sent) return
  const { name } = sent.save
  if (!name) return startNew({ paletteSave: sent })
  const findRow = () => scripts.data?.find((row) => row.name === name)
  if (!findRow()) await (loading || scripts.reload()).catch(() => null)
  if (findRow()) return edit(findRow(), false, { paletteSave: sent })
  toast.error(__('Could not find the script “{0}”', [name]))
}

// a script by name, from the cached rows at once, else once `loading` brings them
async function openNamed(name, loading) {
  const findRow = () => scripts.data?.find((row) => row.name === name)
  if (!findRow()) await loading.catch(() => null)
  if (findRow()) return edit(findRow())
  toast.error(__('Could not find the script “{0}”', [name]))
}

function openRow(row) {
  edit(row)
}

function startNew(options) {
  edit({ script: NEW_SCRIPT, enabled: true, format: 'page' }, false, options)
}

// a copy is a new row: Save never changes the row it came from
function startCopy(row) {
  edit({
    script: row.script,
    format: row.format,
    summary: row.summary,
    enabled: true,
    suggestedName: getCopyName(row.name || noun, names.value),
  })
}

async function viewFile() {
  const script = await recordSource()
  const slug = props.doctype.toLowerCase().replaceAll(' ', '_')
  edit({ name: `doctypes/${slug}/record`, script }, true)
}

const open = computed({
  get: () => shown.value,
  set: (value) => {
    if (value) shown.value = true
    else whenDiscarded(() => (shown.value = false))
  },
})

function leaveEditor() {
  whenDiscarded(() => (editing.value = null))
}

// the editor saves what it can first; anything left is dropped only after the user says so
async function whenDiscarded(next) {
  await editorRef.value?.saveNow?.()
  if (!editorRef.value?.isDirty) return next()
  dialog.confirm({
    title: __('Discard changes?'),
    message: __('Your changes to this script are not saved.'),
    confirmLabel: __('Discard'),
    theme: 'red',
    onConfirm: next,
  })
}

// the editor stays open: it saves as you type, and a first save names the row
function onSaved(name) {
  changed.value = true
  if (!session.saved.includes(name)) session.saved.push(name)
  const { row } = editing.value
  if (row.name !== name)
    editing.value = { ...editing.value, row: { ...row, name } }
  scripts.reload()
}

async function toggle(row, enabled) {
  row.enabled = enabled
  try {
    await call('crm.api.customize.save_script', {
      doctype: props.doctype,
      view: 'Form',
      name: row.name,
      enabled,
    })
    changed.value = true
  } catch (error) {
    row.enabled = !enabled
    toast.error(error?.messages?.[0] || __('Could not change the script'))
  }
}

// `order` is every row's name, the winner first
async function reorder(order) {
  const before = scripts.data?.map((row) => row.name) || []
  if (order.join('\n') === before.join('\n')) return
  await saveOrder(order, before)
  // said in the dialog: a toast's Undo cannot be clicked past the modal's overlay
  showOrderSaved({ order, before })
}

// the last reorder, while "Order saved · Undo" shows
const lastOrder = shallowRef(null)
let orderNoteTimer = null
function showOrderSaved(value) {
  clearTimeout(orderNoteTimer)
  lastOrder.value = value
  if (value) orderNoteTimer = setTimeout(() => (lastOrder.value = null), 8000)
}

async function undoOrder() {
  const { order, before } = lastOrder.value
  showOrderSaved(null)
  await saveOrder(before, order)
}

async function saveOrder(order, previous) {
  const byName = Object.fromEntries(rows.value.map((row) => [row.name, row]))
  rows.value = withPriorities(order.map((name) => byName[name]))
  try {
    const saved = await call('crm.api.customize.ui.reorder_scripts', {
      doctype: props.doctype,
      view: 'Form',
      names: order,
    })
    // the reply has no sources: the editor still needs them
    scripts.setData(saved.map((row) => ({ ...byName[row.name], ...row })))
    changed.value = true
  } catch (error) {
    rows.value = withPriorities(previous.map((name) => byName[name]))
    toast.error(error?.messages?.[0] || __('Could not save the order'))
    throw error
  }
}

function confirmDelete(row) {
  dialog.danger({
    title: __('Delete “{0}”?', [row.name]),
    message: __(
      'The script is removed for everyone and cannot be restored. To keep it for later, turn it off instead.',
    ),
    onConfirm: async () => {
      await call('crm.api.customize.delete_script', { name: row.name })
      changed.value = true
      await scripts.reload()
    },
  })
}
</script>
