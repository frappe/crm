import { removeCachedRows, updateCachedRows } from '@/data/listCache'
import { getScript } from '@/data/script'
import { forgetRecordBody } from '@/data/recordBodyData'
import { getMeta } from '@/stores/meta'
import { useAttachments } from '@/composables/useAttachments'
import { runSequentially, parseAssignees, sanitizeText } from '@/utils'
import { landOn } from '@/fieldKit/landing'
import { findMissingRequired } from '@/utils/fieldTransforms'
import { getWritableChanges } from '@/utils/recordPage'
import { getDoctypeNoun } from '@/utils/doctypeRoutes'
import {
  CONFIRM_RECIPIENT_CHANGE,
  confirmRecipientChange,
  isRecipientChangeRefusal,
} from '@/utils/whatsappRecipient'
import {
  getFetchSource,
  getFieldsToFetch,
  getPendingFetchFields,
  getSourceFieldnames,
} from '@/utils/fetchFrom'
import { call, createDocumentResource, createResource, toast } from 'frappe-ui'
import {
  effectScope,
  getCurrentInstance,
  reactive,
  ref,
  toRaw,
  watch,
} from 'vue'

const documentsCache = {}
const controllersCache = {}
const assigneesCache = {}
const permissionsCache = {}

// Deleting a doc triggers a realtime `doc_update` event (sent by the
// framework as part of `delete_doc`), which makes the still-mounted document
// resource refetch and hit a DoesNotExistError right as we're navigating
// away. Docs marked here have that one expected error swallowed instead of
// surfaced as an error page.
const intentionallyDeletedDocs = new Set()

export function markDocumentAsDeleted(doctype, docname) {
  intentionallyDeletedDocs.add(`${doctype}:${docname}`)
}

/** Whether this record is being, or was just, deleted from this tab. */
export function isDocumentDeleted(doctype, docname) {
  return intentionallyDeletedDocs.has(`${doctype}:${docname}`)
}

// Called once the delete request has completed, so a reused docname
// doesn't have a later, unrelated error silently swallowed. Kept separate
// from markDocumentAsDeleted so the marker survives the full (possibly
// slow) delete request instead of a fixed window starting before it.
export function expireDeletionMarker(doctype, docname) {
  const key = `${doctype}:${docname}`
  setTimeout(() => intentionallyDeletedDocs.delete(key), 10000)
}

// Called if the delete request itself fails, so a legitimate later
// DoesNotExistError for this doc isn't silently swallowed.
export function unmarkDocumentAsDeleted(doctype, docname) {
  intentionallyDeletedDocs.delete(`${doctype}:${docname}`)
}

/**
 * Deletes a record. It is marked first: Frappe's doc_update for the delete can
 * reach the still-open record before the call returns.
 */
export async function deleteDocument(doctype, docname) {
  markDocumentAsDeleted(doctype, docname)
  try {
    await call('frappe.client.delete', { doctype, name: docname })
  } catch (error) {
    unmarkDocumentAsDeleted(doctype, docname)
    throw error
  }
  expireDeletionMarker(doctype, docname)
  removeCachedRows(doctype, docname)
  forgetRecordBody(doctype, docname)
  const resource = documentsCache[doctype]?.[docname]
  if (resource) resource.deleted = true
}

/**
 * A deleted record is never fetched again. Frappe's doc_update for the delete
 * would refetch it, fail, and empty its doc under the page or dialog still
 * showing it, whose record script then reads a null doc.
 */
function skipFetchOnceDeleted(resource, doctype, docname) {
  // a resource with no get fetch (a test's stand-in) never fetches
  if (!resource.get?.fetch || resource.get.skipsDeleted) return
  const fetch = resource.get.fetch
  resource.get.fetch = (...args) =>
    resource.deleted || isDocumentDeleted(doctype, docname)
      ? Promise.resolve(resource.doc)
      : fetch.apply(resource.get, args)
  resource.get.skipsDeleted = true
}

// frappe-ui rethrows a failed load after its onError ran; a missing record's
// load already says so (toast or error page), so it must not also surface as
// an uncaught error. A test's stand-in may have no fetch, or one with no promise.
function fetchQuietly(resource) {
  if (!resource?.fetch) return
  Promise.resolve(resource.fetch()).catch(() => {})
}

/** The record's values when a page of this tab has loaded it, else null. */
export function getLoadedDocument(doctype, docname) {
  return documentsCache[doctype]?.[docname]?.doc || null
}

/** Whether a record this tab has loaded holds changes not yet saved. */
export function hasUnsavedDocuments() {
  return Object.values(documentsCache).some((records) =>
    Object.values(records).some((resource) => resource?.isDirty),
  )
}

/**
 * Drop a record from this tab's caches, so the next caller loads it afresh: a
 * record opened again after its delete, or one whose load failed.
 */
export function forgetDocument(doctype, docname) {
  // frappe-ui keeps the resource; useDocument fetches it again as it is made again
  documentsCache[doctype][docname].deleted = false
  for (const cache of [
    documentsCache,
    controllersCache,
    assigneesCache,
    permissionsCache,
  ]) {
    delete cache[doctype]?.[docname]
  }
}

/**
 * `checkModified`: save through crm.api.record.update_record, which refuses a
 * save when a field it changes was saved by someone else after the record was
 * loaded. The refusal is kept on the document as `conflict`. A document this
 * call creates does not reload itself on realtime updates, so unsaved edits are
 * never replaced behind the user's back; the caller reloads it when nothing is
 * unsaved.
 *
 * `toastLoadErrors: false`: a record that is missing or not permitted raises
 * no toast, for a caller that shows its own error page.
 */
export function useDocument(
  doctype,
  docname,
  { checkModified = false, toastLoadErrors = true, ...resourceOverrides } = {},
) {
  if (typeof docname === 'number') docname = String(docname)
  const { setupScript, scripts, hasNoScripts } = getScript(doctype)
  const meta = getMeta(doctype)
  const { trackOldFile, processPendingDeletions } = useAttachments(
    doctype,
    docname,
  )

  const vm = getCurrentInstance()?.proxy
  documentsCache[doctype] = documentsCache[doctype] || {}
  if (docname && documentsCache[doctype][docname]?.deleted)
    forgetDocument(doctype, docname)

  const error = ref('')

  if (!documentsCache[doctype][docname || '']) {
    if (docname) {
      documentsCache[doctype][docname] = createDocumentResource(
        {
          realtime: Boolean(vm?.$socket) && !checkModified,
          doctype: doctype,
          name: docname,
          // fetched below, where onError has already said what a failed load means
          auto: false,
          onSuccess: async () => await setupFormScript(),
          onError: (err) => {
            // kept until it expires: the timeline checks it after this refetch
            if (
              err.exc_type === 'DoesNotExistError' &&
              isDocumentDeleted(doctype, docname)
            ) {
              return
            }
            error.value = err
            if (!toastLoadErrors) return
            if (err.exc_type === 'DoesNotExistError') {
              // the server's message names the doctype and the record's ID
              toast.error(__('{0} not found', [getDoctypeNoun(doctype)]))
            }
            if (err.exc_type === 'PermissionError') {
              toast.error(
                __(
                  err.messages[0] ||
                    'You do not have permission to access this document',
                ),
              )
            }
          },
          setValue: {
            onSuccess: () => onSentSaved(documentsCache[doctype][docname]),
            onError: (err) => {
              if (isRecipientChangeRefusal(err)) {
                resaveWithRecipientConfirmation(err)
                return
              }

              triggerOnError(err)

              if (err.exc_type == 'MandatoryError') {
                const fieldName = err.messages
                  .map((msg) => {
                    let arr = msg.split(': ')
                    return arr[arr.length - 1].trim()
                  })
                  .join(', ')
                toast.error(__('Mandatory field error: {0}', [fieldName]))
                return
              }

              err.messages?.forEach((msg) => {
                toast.error(msg)
              })

              if (!err.messages?.length) {
                toast.error(__('An error occurred while updating the document'))
              }

              console.error(err)
            },
          },
          ...resourceOverrides,
        },
        vm,
      )
      keepCachedDocClean(documentsCache[doctype][docname])
      skipFetchOnceDeleted(documentsCache[doctype][docname], doctype, docname)
      fetchQuietly(documentsCache[doctype][docname].get)
      if (!documentsCache[doctype][docname].fieldHtmlMap) {
        documentsCache[doctype][docname].fieldHtmlMap = {}
      }
      if (!documentsCache[doctype][docname].fieldPropertyOverrides) {
        documentsCache[doctype][docname].fieldPropertyOverrides = {}
      }

      // Override the submit function to trigger validation before submitting
      // TODO: fix validate function to return error message instead of throwing error in frappe-ui and remove try-catch block here
      const _save = documentsCache[doctype][docname].save
      const _originalSubmit = _save.submit
      _save.submit = async function (...args) {
        try {
          await triggerOnValidate()
        } catch (err) {
          console.error(err)
          return
        }
        const mandatory = checkMandatory()
        if (mandatory) return
        // kept so a save resent after the WhatsApp recipient prompt still
        // runs the caller's onSuccess
        _save.submitOptions = args[1]
        if (documentsCache[doctype][docname].checkModified) {
          return saveWithModified(args[1])
        }
        return _originalSubmit.apply(_save, args)
      }
    } else {
      documentsCache[doctype][''] = reactive({
        doc: { __newDocument: true, doctype },
        fieldPropertyOverrides: {},
      })
      setupFormScript()
    }
  }

  // decided per save: the record may have been cached by another caller first
  if (checkModified && docname) {
    documentsCache[doctype][docname].checkModified = true
  }

  // `changed`: the fieldnames the save wrote, which afterSave gets; a `quiet`
  // save, as a Kanban drop's, shows no toast
  function onSaved(changed, { quiet = false } = {}) {
    updateCachedRows(doctype, documentsCache[doctype][docname].doc)
    triggerOnSave(changed)
    if (!quiet) toast.success(__('Document updated successfully'))
    processPendingDeletions()
  }

  // a frappe-ui save or setValue succeeded; its onSuccess runs while it loads
  function onSentSaved(resource) {
    const sent = [
      resource.save,
      resource.setValue,
      resource.setValueDebounced,
    ].find((request) => request.loading)
    const quiet = sent === resource.save && resource.save.submitOptions?.quiet
    onSaved(Object.keys(sent?.params?.fieldname || {}), { quiet })
  }

  async function saveWithModified(options = {}, confirm = {}) {
    const { onSuccess, onError, quiet } = options
    const resource = documentsCache[doctype][docname]
    const values = getWritableChanges(
      meta.doctypeMeta.value,
      resource.doc,
      resource.originalDoc,
    )
    if (!Object.keys(values).length) return resource.doc

    resource.save.loading = true
    try {
      await call('crm.api.record.update_record', {
        doctype,
        name: docname,
        values,
        original: Object.fromEntries(
          Object.keys(values).map((field) => [
            field,
            resource.originalDoc[field] ?? null,
          ]),
        ),
        ...confirm,
      })
      resource.conflict = null
      await resource.reload()
      onSaved(Object.keys(values), { quiet })
      onSuccess?.(resource.doc)
      return resource.doc
    } catch (err) {
      if (isRecipientChangeRefusal(err)) {
        if (await confirmRecipientChange(err)) {
          return saveWithModified(options, CONFIRM_RECIPIENT_CHANGE)
        }
        restoreSavedValues(resource, Object.keys(values))
      } else if (err.exc_type === 'TimestampMismatchError') {
        resource.conflict = { values }
      } else {
        triggerOnError(err)
        toast.error(
          err.messages?.[0] ||
            __('An error occurred while updating the document'),
        )
      }
      onError?.(err)
    } finally {
      resource.save.loading = false
    }
  }

  // Goes straight to set_value because a frappe-ui resource cannot add a param.
  async function resaveWithRecipientConfirmation(err) {
    const resource = documentsCache[doctype][docname]
    const failed = [
      resource.save,
      resource.setValue,
      resource.setValueDebounced,
    ].find((r) => r.error === err)
    if (!failed?.params) return

    if (!(await confirmRecipientChange(err))) {
      restoreSavedValues(resource, Object.keys(failed.params.fieldname))
      return
    }

    try {
      const saved = await call('frappe.client.set_value', {
        ...failed.params,
        ...CONFIRM_RECIPIENT_CHANGE,
      })
      await resource.reload()
      onSaved(Object.keys(failed.params.fieldname))
      failed.submitOptions?.onSuccess?.(saved)
    } catch (error) {
      toast.error(
        error.messages?.[0] ||
          __('An error occurred while updating the document'),
      )
    }
  }

  // frappe-ui's own rollback after a failed `save` keeps the edit, because it
  // snapshots the doc after the field was already changed.
  function restoreSavedValues(resource, fields) {
    for (const field of fields) {
      resource.doc[field] = resource.originalDoc[field]
    }
  }

  assigneesCache[doctype] = assigneesCache[doctype] || {}

  if (!assigneesCache[doctype][docname || '']) {
    assigneesCache[doctype][docname || ''] = createResource({
      url: 'crm.api.record.get_assignees',
      method: 'GET',
      cache: `assignees:${doctype}:${docname}`,
      params: {
        doctype: doctype,
        name: docname,
      },
      transform: (data) => parseAssignees(data),
    })
    if (docname) fetchQuietly(assigneesCache[doctype][docname])
  }

  permissionsCache[doctype] = permissionsCache[doctype] || {}

  if (!permissionsCache[doctype][docname || '']) {
    permissionsCache[doctype][docname || ''] = createResource({
      url: 'frappe.client.get_doc_permissions',
      cache: `permissions:${doctype}:${docname}`,
      auto: docname ? true : false,
      params: {
        doctype: doctype,
        docname: docname,
      },
      initialData: { permissions: {} },
    })
  }

  async function setupFormScript() {
    if (
      controllersCache[doctype] &&
      typeof controllersCache[doctype][docname || ''] === 'object'
    ) {
      return
    }

    if (!controllersCache[doctype]) {
      controllersCache[doctype] = {}
    }

    controllersCache[doctype][docname || ''] = {}

    const context = documentsCache[doctype][docname || '']
    try {
      await runFormScripts(context)
    } finally {
      // the record page opens its tabs only now, so a script's tabOrder never makes them jump
      context.scriptsLoaded = true
    }
  }

  async function runFormScripts(context) {
    const controllersArray = await setupScript(context)

    if (!controllersArray || controllersArray.length === 0) return

    const organizedControllers = {}
    for (const controller of controllersArray) {
      const controllerKey = controller._className || controller.constructor.name
      if (!organizedControllers[controllerKey]) {
        organizedControllers[controllerKey] = []
      }
      organizedControllers[controllerKey].push(controller)
    }
    controllersCache[doctype][docname || ''] = organizedControllers

    // onRender starts without waiting for onLoad, as it always has
    const results = await Promise.allSettled([
      triggerOnLoad(),
      triggerOnRender(),
    ])
    for (const { reason } of results.filter((r) => r.status === 'rejected')) {
      console.error(`CRM Script: ${doctype} form script failed`, reason)
    }
  }

  function getControllers(row = null) {
    const _doctype = row?.doctype || doctype
    const controllerKey = _doctype.replace(/\s+/g, '')

    const docControllers = controllersCache[doctype]?.[docname || '']

    if (
      typeof docControllers === 'object' &&
      docControllers !== null &&
      !Array.isArray(docControllers)
    ) {
      return docControllers[controllerKey] || []
    }
    return []
  }

  function checkMandatory() {
    const fields = meta?.doctypesMeta?.[doctype]?.fields || []
    const labels = markMissingRequired(fields)
    if (!labels.length) return
    const message = __('Mandatory fields required: {0}', [labels.join(', ')])
    toast.error(message)
    return message
  }

  /**
   * Marks the required fields among `fields` that the record leaves empty, and lands on
   * the first (see requiredErrors); their labels, none when all are filled.
   */
  function markMissingRequired(fields) {
    const resource = documentsCache[doctype][docname || '']
    const missing = findMissingRequired(fields, resource.doc, {
      propertyOverrides: resource.fieldPropertyOverrides || {},
      doctypesMeta: meta?.doctypesMeta || {},
    })
    // a reload or a fresh new record brings another doc, which has no marks
    resource.missingRequired = { doc: toRaw(resource.doc), fields: missing }
    if (missing.length)
      landOn(resource, missing[0].table || missing[0].fieldname)
    return missing.map((field) => field.label)
  }

  async function triggerOnLoad() {
    const handler = async function () {
      await (this.onLoad?.() || this.on_load?.() || this.onload?.())
    }
    await trigger(handler)
  }

  async function triggerOnRender() {
    const handler = async function () {
      await (this.onRender?.() || this.on_render?.() || this.refresh?.())
    }
    await trigger(handler)
  }

  async function triggerOnBeforeCreate() {
    const args = Array.from(arguments)
    const handler = async function () {
      await (this.onBeforeCreate?.(...args) || this.on_before_create?.(...args))
    }
    await trigger(handler)
  }

  async function triggerOnValidate() {
    const handler = async function () {
      await (this.onValidate?.() || this.on_validate?.() || this.validate?.())
    }
    await trigger(handler)
  }

  async function triggerOnSave(changed = []) {
    const handler = async function () {
      await (this.onSave?.(changed) || this.on_save?.(changed))
    }
    await trigger(handler)
  }

  async function triggerOnError() {
    const handler = async function () {
      await (this.onError?.() || this.on_error?.())
    }
    await trigger(handler)
  }

  async function fetchLinkValues(linkDoctype, linkValue, sourceFieldnames) {
    try {
      return await call('frappe.client.get_value', {
        doctype: linkDoctype,
        filters: linkValue,
        fieldname: sourceFieldnames,
      })
    } catch (error) {
      // the server sets these again on save, so a failed preview can be ignored
      console.warn('Could not fetch linked values from', linkDoctype, error)
      return {}
    }
  }

  function setFetchedValues(target, fields, linkValues) {
    fields.forEach((f) => {
      const { source } = getFetchSource(f.fetch_from)
      target[f.fieldname] = linkValues[source] ?? null
    })
  }

  async function applyFetchFrom(fieldname, value, row) {
    const target = row || documentsCache[doctype][docname || ''].doc
    const targetDoctype = row?.doctype || doctype
    const fields = getMeta(targetDoctype).doctypeMeta.value?.fields || []

    const linkDf = fields.find((f) => f.fieldname === fieldname)
    if (typeof linkDf?.options !== 'string') return

    const fieldsToFetch = getFieldsToFetch(fields, fieldname)
    if (!fieldsToFetch.length) return

    if (!value) {
      fieldsToFetch.forEach((f) => (target[f.fieldname] = null))
      return
    }

    const pending = getPendingFetchFields(fields, fieldname, target)
    if (!pending.length) return

    const sources = getSourceFieldnames(pending)
    const linkValues = await fetchLinkValues(linkDf.options, value, sources)

    // the link may have been changed again while this request was in flight
    if (target[fieldname] !== value) return
    // frappe.client.get_value applies permissions, an unreadable link returns {}
    if (!Object.keys(linkValues).length) return

    setFetchedValues(target, pending, linkValues)
  }

  async function triggerOnChange(fieldname, _value, row) {
    const value = sanitizeText(_value)
    let oldValue = null
    if (row) {
      oldValue = row[fieldname]
      row[fieldname] = value
    } else {
      oldValue = documentsCache[doctype][docname || ''].doc[fieldname]
      documentsCache[doctype][docname || ''].doc[fieldname] = value
      trackOldFile(oldValue, value)
    }

    await applyFetchFrom(fieldname, value, row)

    const handler = async function () {
      this.value = value
      this.oldValue = oldValue
      if (row) {
        this.currentRowIdx = row.idx
      }
      await this[fieldname]?.()
    }

    try {
      await trigger(handler, row)
    } catch (error) {
      console.error(handler)
      throw error
    }
  }

  async function triggerButton(fieldname, row) {
    const handler = async function () {
      if (row) {
        this.currentRowIdx = row.idx
      }
      await this[fieldname]?.()
    }
    await trigger(handler, row)
  }

  async function triggerOnRowAdd(row) {
    const handler = async function () {
      this.currentRowIdx = row.idx
      this.value = row
      await this[row.parentfield + '_add']?.()
    }

    await trigger(handler, row)
  }

  // `rows` are the rows left after the delete, `removedRows` the ones taken out
  async function triggerOnRowRemove(selectedRows, rows, removedRows = []) {
    const anyRow = rows[0] || removedRows[0]
    if (!anyRow) return
    const handler = async function () {
      if (selectedRows.size === 1) {
        const selectedRow = Array.from(selectedRows)[0]
        this.currentRowIdx = rows.find((r) => r.name === selectedRow)?.idx
      } else {
        delete this.currentRowIdx
      }

      this.selectedRows = Array.from(selectedRows)
      this.rows = rows
      this.removedRows = removedRows

      await this[anyRow.parentfield + '_remove']?.()
    }

    await trigger(handler, anyRow)
  }

  async function triggerOnCreateLead() {
    const args = Array.from(arguments)
    const handler = async function () {
      await (this.onCreateLead?.(...args) || this.on_create_lead?.(...args))
    }
    await trigger(handler)
  }

  async function triggerConvertToDeal() {
    const args = Array.from(arguments)
    const handler = async function () {
      await (this.convertToDeal?.(...args) || this.convert_to_deal?.(...args))
    }
    await trigger(handler)
  }

  function setFieldHtml(fieldname, html) {
    const cache = documentsCache[doctype][docname || '']
    if (!cache.fieldHtmlMap) cache.fieldHtmlMap = {}
    cache.fieldHtmlMap[fieldname] = html
  }

  async function trigger(taskFn, row = null) {
    const controllers = getControllers(row)
    if (!controllers.length) return

    const tasks = controllers.map(
      (controller) => async () => await taskFn.call(controller),
    )

    await runSequentially(tasks)
  }

  return {
    document: documentsCache[doctype][docname || ''],
    assignees: assigneesCache[doctype][docname || ''],
    permissions: permissionsCache[doctype][docname || ''],
    scripts,
    hasNoScripts,
    error,
    getControllers,
    triggerOnLoad,
    triggerOnRender,
    triggerOnBeforeCreate,
    markMissingRequired,
    triggerOnValidate,
    triggerOnSave,
    triggerOnError,
    triggerOnChange,
    triggerButton,
    triggerOnRowAdd,
    triggerOnRowRemove,
    setupFormScript,
    triggerOnCreateLead,
    triggerConvertToDeal,
    setFieldHtml,
  }
}

/**
 * frappe-ui draws a record read from IndexedDB without its originalDoc, so it
 * looks edited until the refresh: Save turns on and leaving asks to discard.
 * The cached record is what the user last saw saved, so it is the original.
 */
function keepCachedDocClean(resource) {
  // the resource outlives the page that made it
  effectScope(true).run(() => {
    watch(
      () => resource.doc,
      (doc) => {
        if (!doc || resource.originalDoc) return
        resource.originalDoc = JSON.parse(JSON.stringify(doc))
        resource.isDirty = false
      },
    )
  })
}
