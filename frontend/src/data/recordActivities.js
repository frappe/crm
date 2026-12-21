import {
  applyFirstPage,
  createHistoryPagination,
  createPagedSources,
  isPagedRow,
} from '@framework/ui/components/ActivityTimeline/pagination'
import { subscribeToDoc } from '@framework/ui/socket'
import {
  createLentEmailPaging,
  isLentEmail,
  isOlderLentEmail,
  withLentEmailPaging,
} from '@/data/lentEmails'
import { createInDialog } from '@/utils/recordDialog'
import { isDocumentDeleted } from '@/data/document'
import { onRecordDialogWrite } from '@/utils/recordDialog'
import { createResource, getCachedResource } from 'frappe-ui'
import { useDebounceFn } from '@vueuse/core'
import {
  computed,
  onBeforeUnmount,
  onMounted,
  reactive,
  shallowReactive,
} from 'vue'

/** The record tabs whose feed pages in older emails and milestones. */
export const PAGED_TABS = ['activity', 'emails']

// frappe-ui hands a cached resource back with its first options, so its
// onSuccess feeds the first visit's paging state: keep one per record
const recordPaging = new Map()

// one save sends several doc_updates: wait a moment, then fetch once
const REFRESH_DEBOUNCE_MS = 300
// the records whose timeline is made: frappe-ui's resource cache is not
// reactive, so a computed reading a timeline's tasks runs again once it is
const madeTimelines = shallowReactive(new Set())

/**
 * A record's timeline from crm.api.record.get_activities, in the row shape
 * @framework/ui's ActivityTimeline takes. Older emails and milestones page in
 * through Frappe's get_more_* methods, older emails another record lends too;
 * the feed refetches when the record or its comments, emails and attachments
 * change. `olderEmails` pages the same history for a view that shows only
 * emails, such as the Inbox pane.
 */
export function useRecordActivities(doctype, name, socket) {
  const { pagedSources, lentEmails } = getRecordPaging(doctype, name)
  const timeline = createResource({
    url: 'crm.api.record.get_activities',
    method: 'GET',
    params: { doctype, name },
    cache: getCacheKey(doctype, name),
    auto: true,
    // a reload keeps the older pages already loaded
    transform: (response) => [
      ...response.activities,
      ...getOlderPagedRows(timeline.data, response),
    ],
    onSuccess: (response) => {
      // once paged to the end, a reload's first page says "more" again
      const isPagedToEnd =
        !pagedSources.hasMoreEmails.value &&
        hasOlderOwnEmails(timeline.data, response)
      applyFirstPage(pagedSources, response)
      if (isPagedToEnd) pagedSources.hasMoreEmails.value = false
      lentEmails.applyFirstPage(response)
    },
  })
  madeTimelines.add(`${doctype}:${name}`)

  let isMounted = false
  // Frappe sends a doc_update for a delete too: a refresh due after the page
  // closed, or for a record this tab deleted, would fetch a record that is gone
  const refresh = useDebounceFn(() => {
    if (isMounted && !isDocumentDeleted(doctype, name)) timeline.reload()
  }, REFRESH_DEBOUNCE_MS)
  const onDocUpdate = (data) => {
    if (data?.doctype === doctype && String(data.name) === String(name)) {
      refresh()
    }
  }
  const onDocinfoUpdate = (data) => {
    const doc = data?.doc
    if (
      doc?.reference_doctype === doctype &&
      String(doc.reference_name) === String(name)
    ) {
      refresh()
    }
  }

  // a note, task or call log saved or deleted in its dialog over the record
  onRecordDialogWrite(null, refresh)

  let leaveRoom = () => {}
  onMounted(() => {
    isMounted = true
    if (!socket) return
    leaveRoom = subscribeToDoc(socket, doctype, name)
    socket.on('doc_update', onDocUpdate)
    socket.on('docinfo_update', onDocinfoUpdate)
  })
  onBeforeUnmount(() => {
    isMounted = false
    leaveRoom()
    socket?.off('doc_update', onDocUpdate)
    socket?.off('docinfo_update', onDocinfoUpdate)
  })

  const paginate = withLentEmailPaging(
    createHistoryPagination(doctype, name, timeline, pagedSources),
    lentEmails,
    timeline,
  )
  return {
    timeline,
    paginate,
    // for a view of emails only: whether older ones are left, its own or lent
    olderEmails: reactive({
      hasMore: computed(
        () => pagedSources.hasMoreEmails.value || lentEmails.hasNextPage.value,
      ),
      isLoading: computed(() => paginate.isFetchingNextPage),
      fetch: paginate.fetchNextPage,
    }),
  }
}

/**
 * The rows of older pages a reload keeps: paged rows the new first page does not cover. An email
 * as new as the first page's oldest one would be on it, so one missing from it was deleted.
 * Emails another record lent follow the same rule per record.
 */
export function getOlderPagedRows(rows, response) {
  const keys = new Set(response.activities.map((row) => row.key))
  const oldestEmail = response.activities
    .filter((row) => row.type === 'email' && isPagedRow(row))
    .map((row) => row.timestamp)
    .sort()[0]
  return (rows || []).filter((row) => {
    if (keys.has(row.key)) return false
    if (isLentEmail(row)) return isOlderLentEmail(row, response)
    if (!isPagedRow(row)) return false
    if (row.type !== 'email') return true
    return Boolean(response.has_more_emails && row.timestamp < oldestEmail)
  })
}

/** Whether the rows hold the record's own emails from pages older than the response's first page. */
export function hasOlderOwnEmails(rows, response) {
  const keys = new Set(response.activities.map((row) => row.key))
  return (rows || []).some(
    (row) => row.type === 'email' && !isLentEmail(row) && !keys.has(row.key),
  )
}

/** The CRM Tasks of a record's open timeline, as its task rows carry them. */
export function getRecordTasks(doctype, name) {
  if (!madeTimelines.has(`${doctype}:${name}`)) return []
  const timeline = getCachedResource(getCacheKey(doctype, name))
  return (timeline?.data || [])
    .filter((row) => row.type === 'task')
    .map((row) => row.data)
}

/** Whether a record's open timeline has loaded, so its tasks are known. */
export function isRecordTimelineLoaded(doctype, name) {
  if (!madeTimelines.has(`${doctype}:${name}`)) return false
  return Boolean(getCachedResource(getCacheKey(doctype, name))?.data)
}

// CRM's own forms for what a record's tabs add, by quick action key
const ACTIVITY_FORMS = {
  note: { doctype: 'FCRM Note', title: 'Note' },
  task: { doctype: 'CRM Task', title: 'Task' },
  logCall: { doctype: 'CRM Call Log', title: 'Call Log' },
}

/**
 * Open the form for a new note, task or call log (`key`) linked to the
 * record; its timeline reloads, and `onCreated` runs, once one is created.
 * False for another key.
 */
export function openActivityForm(key, doctype, name, onCreated) {
  const form = ACTIVITY_FORMS[key]
  if (!form) return false
  const defaults = { reference_doctype: doctype, reference_docname: name }
  createInDialog(form.doctype, defaults, () => {
    reloadRecordActivities(doctype, name)
    onCreated?.()
  })
  return true
}

/** Refetch a record's open timeline, for a change no realtime event reports, such as a note edit. */
export function reloadRecordActivities(doctype, name) {
  getCachedResource(getCacheKey(doctype, name))?.reload()
}

function getRecordPaging(doctype, name) {
  const key = `${doctype}:${name}`
  if (!recordPaging.has(key)) {
    recordPaging.set(key, {
      pagedSources: createPagedSources(),
      lentEmails: createLentEmailPaging(),
    })
  }
  return recordPaging.get(key)
}

function getCacheKey(doctype, name) {
  return ['RecordActivities', doctype, name]
}
