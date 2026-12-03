import { reloadSidebar } from '@/stores/sidebar'
import { usersStore } from '@/stores/users'
import { BUILT_IN_DOCTYPES } from '@/utils/navigation'
import { call, dialog, frappeRequest, toast } from 'frappe-ui'
import { computed, reactive } from 'vue'
import * as Rows from './rows'

const VIEW_SETTINGS = 'CRM View Settings'

const SCOPED_FIELDS = {
  selected: null,
  adding: null,
  refusal: null,
  opensRefusal: null,
  error: null,
  stale: false,
  resetNote: false,
}

/** The Customize sidebar dialog: one layer at a time, edited as a draft and saved whole. */
export const editor = reactive({
  open: false,
  loading: false,
  saving: false,
  layer: 'user',
  canEditSite: false,
  itemTypes: [],
  modified: null,
  siteModified: null,
  opened: [],
  rows: [],
  below: [],
  showHidden: false,
  ...SCOPED_FIELDS,
})

export const changed = computed(() =>
  Rows.isChanged(editor.opened, editor.rows),
)
/** The opened layer differs from the layer below; a stored layer can hold no changes. */
export const hasOwnChanges = computed(() =>
  Rows.isChanged(editor.below, editor.opened),
)
export const current = computed(() => Rows.find(editor.rows, editor.selected))

export async function openEditor() {
  // The roles the shipped "Frappe CRM" Sidebar names as its editors.
  const canEditSite = usersStore().isManager()
  Object.assign(editor, { open: true, showHidden: false, canEditSite })
  await load('user')
}

export async function switchTo(layer) {
  if (changed.value || layer === editor.layer) return
  if (layer === 'site' && !editor.canEditSite) return
  await load(layer)
}

async function load(layer) {
  editor.loading = true
  try {
    const state = await frappeRequest({
      url: '/api/method/crm.api.sidebar.get_sidebar_layer',
      method: 'GET',
      params: { layer },
    })
    applyLayer(layer, state)
  } finally {
    editor.loading = false
  }
}

/** `modified` and `site_modified` go back to the save exactly as they came. */
function applyLayer(layer, state) {
  const rows = Rows.fromLayer(state.items)
  Object.assign(editor, {
    ...SCOPED_FIELDS,
    layer,
    itemTypes: state.item_types || [],
    modified: state.modified,
    siteModified: state.site_modified,
    opened: rows,
    rows,
    below: Rows.fromLayer(state.below),
  })
}

export function choose(key) {
  Object.assign(editor, {
    selected: key,
    adding: null,
    refusal: null,
    opensRefusal: null,
  })
}

let adds = 0
export function startAdding(type) {
  Object.assign(editor, {
    adding: { type, id: ++adds },
    refusal: null,
  })
}

/** Apply an edit; a refusal is shown under the fields and leaves the draft as it was. */
function apply(next) {
  if (typeof next === 'string') {
    editor.refusal = next
    return false
  }
  editor.rows = next
  editor.refusal = null
  return true
}

export function update(fields) {
  apply(Rows.update(editor.rows, editor.selected, fields, editor.below))
}

export function toggleHidden() {
  const key = editor.selected
  if (!apply(Rows.toggleHidden(editor.rows, key))) return
  if (Rows.find(editor.rows, key).hidden && !editor.showHidden)
    editor.selected = null
}

export function nest(parentKey) {
  apply(Rows.nest(editor.rows, editor.selected, parentKey))
}

export function moveBy(key, by) {
  const isShown = (row) => Rows.isListed(editor.rows, row, editor.showHidden)
  choose(key)
  apply(Rows.moveBy(editor.rows, key, by, isShown))
}

export function drop(key, onKey) {
  choose(key)
  apply(Rows.drop(editor.rows, key, onKey))
}

export function remove() {
  if (apply(Rows.remove(editor.rows, editor.selected))) {
    editor.selected = null
  }
}

/** Point a DocType row this layer added at another DocType, with the same rules as Add. */
export function changeDoctype(doctype) {
  const row = current.value
  if (!doctype || !row || row.link_to === doctype) return
  editor.opensRefusal = Rows.doctypeRefusal(
    editor.rows,
    doctype,
    BUILT_IN_DOCTYPES,
    row.key,
  )
  if (editor.opensRefusal) return
  const label = row.label === row.link_to ? doctype : row.label
  apply(Rows.update(editor.rows, row.key, { link_to: doctype, label }))
}

export function addDoctype(doctype) {
  const refusal = Rows.doctypeRefusal(editor.rows, doctype, BUILT_IN_DOCTYPES)
  if (refusal) return (editor.refusal = refusal)
  const section = Rows.isCustomSection(current.value) ? current.value.key : null
  const row = {
    key: Rows.newKey(),
    type: 'Link',
    label: doctype,
    link_type: 'DocType',
    link_to: doctype,
    added: 1,
  }
  if (apply(Rows.add(editor.rows, row, section))) finishAdding(row.key)
}

/** A row for a saved view; it stores the view's name and label, never its filters or columns. */
export function addView(view) {
  const refusal = Rows.viewRefusal(editor.rows, view)
  if (refusal) return (editor.refusal = refusal)
  const section = Rows.isCustomSection(current.value) ? current.value.key : null
  const row = {
    key: Rows.newKey(),
    type: 'View',
    label: view.label,
    link_type: VIEW_SETTINGS,
    link_to: String(view.name),
    added: 1,
  }
  if (apply(Rows.add(editor.rows, row, section))) finishAdding(row.key)
}

/** A row that opens a web address or a path on this site, such as a page another app serves. */
export function addUrl(label, url, openInNewTab) {
  const refusal = Rows.urlRefusal(editor.rows, url)
  if (refusal) return (editor.refusal = refusal)
  const section = Rows.isCustomSection(current.value) ? current.value.key : null
  const row = {
    key: Rows.newKey(),
    type: 'Link',
    label: label.trim(),
    link_type: 'URL',
    url,
    open_in_new_tab: openInNewTab ? 1 : 0,
    added: 1,
  }
  if (apply(Rows.add(editor.rows, row, section))) finishAdding(row.key)
}

export function addSection(label, collapsible, keepClosed) {
  const refusal = Rows.sectionLabelRefusal(editor.rows, label)
  if (refusal) return (editor.refusal = refusal)
  const row = {
    key: Rows.newKey(),
    type: 'Section Break',
    label: label.trim(),
    collapsible: collapsible ? 1 : 0,
    keep_closed: collapsible && keepClosed ? 1 : 0,
    added: 1,
  }
  if (apply(Rows.add(editor.rows, row))) finishAdding(row.key)
}

function finishAdding(key) {
  Object.assign(editor, { adding: null, selected: key })
}

/** The layer below as the draft: saving it stores nothing for this layer. */
export function resetToDefault() {
  Object.assign(editor, {
    rows: editor.below,
    selected: null,
    adding: null,
    refusal: null,
    resetNote: true,
  })
}

export function discard() {
  editor.rows = editor.opened
  Object.assign(editor, SCOPED_FIELDS)
}

export async function save() {
  const refusal = Rows.saveRefusal(editor.rows)
  if (refusal) return (editor.error = refusal)
  editor.saving = true
  try {
    const saved = await call('crm.api.sidebar.save_sidebar_layer', {
      layer: editor.layer,
      items: Rows.toPayload(editor.rows),
      modified: editor.modified,
      site_modified: editor.siteModified,
    })
    applyLayer(editor.layer, saved)
    await reloadSidebar()
    editor.open = false
    toast.success(
      editor.layer === 'site'
        ? __('Sidebar saved for everyone')
        : __('Sidebar saved for you'),
    )
  } catch (error) {
    editor.stale = error.exc_type === 'TimestampMismatchError'
    editor.error = error.messages?.[0] || error.message
  } finally {
    editor.saving = false
  }
}

export function cancel() {
  if (!changed.value) return (editor.open = false)
  askToDiscard(
    __('Closing drops the edits you made. Nothing you changed is saved.'),
    __('Discard and close'),
    () => (editor.open = false),
  )
}

/** Load the layer again, and redraw the app sidebar from the same newer data. */
export function reload() {
  const fresh = () => Promise.all([load(editor.layer), reloadSidebar()])
  if (!changed.value) return fresh()
  askToDiscard(
    __('Reloading drops the edits you made. Nothing you changed is saved.'),
    __('Discard and reload'),
    fresh,
  )
}

function askToDiscard(message, label, then) {
  dialog.confirm({
    title: __('Discard your changes?'),
    message,
    confirmLabel: label,
    cancelLabel: __('Keep editing'),
    theme: 'red',
    onConfirm: then,
  })
}

export async function searchDoctypes(txt) {
  return frappeRequest({
    url: '/api/method/crm.api.sidebar.search_sidebar_doctypes',
    method: 'GET',
    params: { txt },
  })
}
