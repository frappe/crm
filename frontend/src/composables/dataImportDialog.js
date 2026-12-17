import { createHashLayer } from '@/composables/hashLayer'
import router from '@/router'
import { getBuiltInPage, getDoctypeLabel } from '@/utils/doctypeRoutes'
import {
  DATA_IMPORT_HASH,
  getDataImportHash,
  parseDataImportHash,
} from '@/utils/layerHash'
import { announceRecordDialogWrite } from '@/utils/recordDialog'
import { call, toast } from 'frappe-ui'
import { reactive, ref, shallowRef, watch } from 'vue'

const IMPORT_STATUS_METHOD =
  'frappe.core.doctype.data_import.data_import.get_import_status'
// a result toast stays long enough to read after a long run
const RESULT_TOAST_DURATION = 10000

/**
 * The import dialog over a list (DataImportDialog.vue, one for the app). It is
 * open while the URL hash is "#data-import" or "#data-import/<import>", so a
 * link or a reload opens it and Back closes it.
 */
const layer = createHashLayer(DATA_IMPORT_HASH, (hash) =>
  Boolean(parseDataImportHash(hash)),
)

export const dataImportOpen = layer.isOpen
export const closeDataImport = layer.close

/**
 * The imports the dialog has shown in this tab and keeps: the one in the
 * dialog, and any still running after the dialog closed, as
 * `{ id, name, doctype, running }`. A running one keeps its toast and reloads
 * its list when it ends.
 */
export const dataImportRuns = reactive([])

/** The run the dialog shows; it stays after a close, until another opens. */
export const shownRun = shallowRef(null)

let lastRunId = 0

/** True from the dialog's first open; App.vue mounts the dialog from then on. */
export const isDataImportUsed = ref(false)
watch(dataImportOpen, (open) => open && (isDataImportUsed.value = true), {
  immediate: true,
})

/**
 * Import into `doctype` from its list: the dialog over the list, on this tab's
 * running import of that doctype if there is one. An older Frappe, whose
 * wizard has no frameless mode, opens the import page instead.
 */
export async function openDataImport(doctype) {
  if (!(await hasFramelessWizard())) {
    return router.push({ name: 'NewDataImport', params: { doctype } })
  }
  const running = dataImportRuns.find(
    (run) => run.running && run.doctype === doctype,
  )
  return showDataImport(running?.name)
}

/** Shows an import in the dialog, a new one with no name: opens it, or moves the open one's address. */
export function showDataImport(name = null) {
  const hash = getDataImportHash(name)
  if (!layer.isOpen.value) return layer.open(hash)
  const { path, query } = router.currentRoute.value
  return router.replace({ path, query, hash })
}

// frappe/frappe#49415 added the frameless wizard; drop this once the CRM pin has it
export async function hasFramelessWizard() {
  const { DataImportWizard } = await import(
    '@framework/ui/components/DataImport'
  )
  return 'frameless' in (DataImportWizard.props ?? {})
}

/**
 * The dialog's address moved: `target` is the import it names now, as
 * `{ name }`, or null once the dialog closed; `previous` is the one before.
 * `listDoctype` is the doctype of the list under it, for a new import.
 */
export function onDataImportAddress(target, previous, listDoctype) {
  const run = shownRun.value
  if (!target) {
    if (previous && run?.running) showRunningToast(run)
    return
  }
  // the first save named the import on screen; the address caught up
  if (previous && run?.name === target.name) return
  // a kept run of this import gives way to a fresh one, which loads where the
  // import is now; the wizard opens on the step that implies
  const kept =
    target.name && dataImportRuns.find((each) => each.name === target.name)
  if (kept) {
    dismissToast(kept)
    removeRun(kept)
  }
  if (run && run !== kept) retireRun(run)
  shownRun.value = addRun(target.name, listDoctype || run?.doctype)
}

/** A run stopped: its list reloads, and a run out of sight gets a result toast. */
export async function endDataImportRun(run, doc) {
  announceRecordDialogWrite(doc.reference_doctype || run.doctype)
  if (run !== shownRun.value) removeRun(run)
  if (run === shownRun.value && dataImportOpen.value) return dismissToast(run)
  if (isOnImportPage(run.name)) return dismissToast(run)
  const status = await call(IMPORT_STATUS_METHOD, {
    data_import_name: doc.name,
  }).catch(() => ({ status: doc.status }))
  const { type, message } = getImportEndToast(run.doctype, status)
  toast[type](message, {
    ...toastOptions(run),
    id: run.toast ?? undefined,
    duration: RESULT_TOAST_DURATION,
  })
  run.toast = null
}

/** The dialog was opened on a name no import has: it closes with a toast. */
export function onDataImportMissing(run) {
  if (run !== shownRun.value || !dataImportOpen.value) return
  toast.error(__('Import {0} not found', [run.name]))
  closeDataImport()
}

/** The dialog's title: "Import leads". */
export function getImportTitle(doctype) {
  return doctype
    ? __('Import {0}', [getImportNoun(doctype)])
    : __('Import data')
}

/** What an import of `doctype` brings in, in a sentence: "leads", or "Site Visit records". */
export function getImportNoun(doctype) {
  const label = getDoctypeLabel(doctype)
  return getBuiltInPage(doctype)
    ? label.toLowerCase()
    : __('{0} records', [label])
}

/** The toast for a run that ended out of sight, as `{ type, message }`, from get_import_status. */
export function getImportEndToast(doctype, status) {
  const noun = getImportNoun(doctype)
  const imported = status?.success || 0
  switch (status?.status) {
    case 'Success':
      return {
        type: 'success',
        message: __('{0} {1} imported', [imported, noun]),
      }
    case 'Partial Success':
      return {
        type: 'warning',
        message: __('{0} {1} imported, {2} failed', [
          imported,
          noun,
          status.failed || 0,
        ]),
      }
    case 'Timed Out':
      return { type: 'error', message: __('Import of {0} timed out', [noun]) }
    case 'Pending':
      return {
        type: 'error',
        message: __('Import of {0} did not start', [noun]),
      }
    default:
      return { type: 'error', message: __('Import of {0} failed', [noun]) }
  }
}

/** The import page, for an older Frappe or the toast's View. */
export function getDataImportPageRoute(name, doctype) {
  if (name) return { name: 'DataImport', params: { importName: name } }
  return { name: 'NewDataImport', params: { doctype: doctype || undefined } }
}

function addRun(name, doctype) {
  const run = reactive({
    id: ++lastRunId,
    name: name || null,
    doctype: doctype || '',
    running: false,
    toast: null,
  })
  dataImportRuns.push(run)
  return run
}

// a run leaves the dialog: a running one stays for its toast and list reload
function retireRun(run) {
  if (run.running) showRunningToast(run)
  else removeRun(run)
}

function removeRun(run) {
  const index = dataImportRuns.indexOf(run)
  if (index !== -1) dataImportRuns.splice(index, 1)
}

function showRunningToast(run) {
  if (run.toast || isOnImportPage(run.name)) return
  run.toast = toast.loading(
    __('Importing {0}…', [getImportNoun(run.doctype)]),
    {
      ...toastOptions(run),
      duration: Infinity,
    },
  )
}

function dismissToast(run) {
  if (run.toast) toast.dismiss(run.toast)
  run.toast = null
}

function toastOptions(run) {
  const route = getDataImportPageRoute(run.name)
  return {
    action: { label: __('View'), onClick: () => router.push(route) },
  }
}

// the import's own page shows its progress and result
function isOnImportPage(name) {
  const { name: routeName, params } = router.currentRoute.value
  return routeName === 'DataImport' && params.importName === name
}
