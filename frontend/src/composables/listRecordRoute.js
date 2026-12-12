import { getDoctypeRoute, getRouteRecord } from '@/utils/doctypeRoutes'
import { inject, nextTick, provide, watch } from 'vue'
import { useRouter } from 'vue-router'

const LIST_VIEW = Symbol('listView')
// how many frames the return mark waits for its row to be drawn
const MARK_FRAMES = 10

/** A list page names its view, so the records it opens lead back to it. */
export function provideListView(viewType, view) {
  provide(LIST_VIEW, { viewType, view })
}

/**
 * The route to a record a list shows. Under a list page it names that page's
 * view, which the record page's breadcrumbs lead back to; elsewhere, as a
 * record's linked list, it is the record's plain route.
 */
export function useRecordRoute() {
  const listView = inject(LIST_VIEW, {})
  return (doctype, name) => getDoctypeRoute(doctype, name, listView)
}

/**
 * The list view a record page was opened from, as { viewType, view } from the
 * query a list's record route gives it; { viewType: null } when from elsewhere.
 */
export function getListViewOrigin(query) {
  const view = query.view || null
  return { viewType: query.viewType || (view ? 'list' : null), view }
}

/**
 * The record a list page came straight back from, by its breadcrumb or the
 * browser's Back, if it is one of `doctype`'s; else null.
 */
export function getReturnedRecord(
  router,
  doctype,
  state = window.history.state,
) {
  // Back leaves the record as the entry ahead; a crumb pushes past it
  const path = state?.forward || state?.back
  const record = path ? getRouteRecord(router.resolve(path)) : null
  return record?.doctype === doctype ? String(record.name) : null
}

/**
 * Marks the row, card or kanban card of the record the user came back from
 * with a tint that fades (.return-mark), once `isReady` says the rows are drawn;
 * `onReturn(name)` runs first, as the list mounts.
 */
export function useReturnMark(doctype, isReady, onReturn = () => {}) {
  const name = getReturnedRecord(useRouter(), doctype)
  if (!name) return
  let isDone = false
  watch(
    isReady,
    async (ready) => {
      if (!ready || isDone) return
      isDone = true
      await nextTick()
      onReturn(name)
      // after the rows are drawn and the list has put its scroll back: virtual
      // rows below the first few mount a frame or two later
      for (let frame = 0; frame < MARK_FRAMES; frame++) {
        await new Promise(requestAnimationFrame)
        if (markRow(name)) return
      }
    },
    { immediate: true },
  )
}

function markRow(name) {
  const cell = document.querySelector(`[data-row-name="${CSS.escape(name)}"]`)
  const row = cell?.closest("[data-slot='list-row']") || cell
  if (!row) return false
  scrollIntoList(row)
  row.classList.add('return-mark')
  row.addEventListener(
    'animationend',
    () => row.classList.remove('return-mark'),
    { once: true },
  )
  return true
}

/**
 * Brings a row hidden above or below its list into the middle of it. Only the
 * list's own up-down scroll moves; scrollIntoView would also scroll the list
 * sideways and the page boxes around it.
 */
function scrollIntoList(row) {
  const scroller = getVerticalScroller(row)
  const box = scroller.getBoundingClientRect()
  const rect = row.getBoundingClientRect()
  if (rect.top >= box.top && rect.bottom <= box.bottom) return
  scroller.scrollTop += rect.top - box.top - (box.height - rect.height) / 2
}

function getVerticalScroller(element) {
  for (let el = element.parentElement; el; el = el.parentElement) {
    const { overflowY } = getComputedStyle(el)
    if (/auto|scroll/.test(overflowY) && el.scrollHeight > el.clientHeight) {
      return el
    }
  }
  return document.scrollingElement
}
