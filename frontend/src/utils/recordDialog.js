// A record of a doctype whose pages.json says `"record": "dialog"` opens in a
// dialog over the page it was opened on. Its address is its own, such as
// /tasks/<name>; the page under it keeps its route and stays mounted.
import {
  BUILT_IN_PAGES,
  getDoctypeRoute,
  getFullPageRoute,
  getRouteRecord,
} from '@/utils/doctypeRoutes'
import { isDialogRecord } from '@/doctypes/views'
import { shallowRef, watch } from 'vue'
import { START_LOCATION } from 'vue-router'

/**
 * The record open in the dialog: `{ doctype, name, path, under }`, where
 * `path` is its address and `under` the route of the page under it.
 */
export const recordDialog = shallowRef(null)

/** The last record a dialog saved or deleted, as `{ doctype }`. */
export const recordDialogWrite = shallowRef(null)

// a direct load shows the list first; the record's address comes after it
let pendingPath = null

/** The dialog record a route opens, as `{ doctype, name }`, or null. */
export function getDialogRecord(route) {
  const record = getRouteRecord(route)
  return record && isDialogRecord(record.doctype) ? record : null
}

/**
 * The router's redirect, if any: an old `?open=<name>` list link goes to the
 * record's address, and a direct load of that address to its list first.
 */
export function getRecordDialogRedirect(to, from) {
  const opened = getOpenLinkRoute(to)
  if (opened) return { ...opened, replace: true }
  const record = getDialogRecord(to)
  if (!record || from !== START_LOCATION) return null
  pendingPath = to.fullPath
  return { ...getDoctypeRoute(record.doctype), replace: true }
}

function getOpenLinkRoute(route) {
  const name = route.query?.open
  const doctype = Object.keys(BUILT_IN_PAGES).find(
    (doctype) => BUILT_IN_PAGES[doctype].list === route.name,
  )
  if (!name || !doctype || !isDialogRecord(doctype)) return null
  return getDoctypeRoute(doctype, name)
}

/** After a navigation: open the dialog of a dialog record's address, or close it. */
export function afterRecordDialogNavigation(router, to, from, failure) {
  if (failure) return void (pendingPath = null)
  if (pendingPath) {
    const path = pendingPath
    pendingPath = null
    return void router.push(path)
  }
  const record = getDialogRecord(to)
  if (!record) return void (recordDialog.value = null)
  const under = getDialogRecord(from)
    ? recordDialog.value?.under ||
      router.resolve(getDoctypeRoute(record.doctype))
    : from
  recordDialog.value = { ...record, path: to.fullPath, under }
}

/** Close `request`'s dialog: back to the page under it, by Back when that is the entry before. */
export function closeRecordDialog(router, request) {
  if (!request || recordDialog.value !== request) return
  const { fullPath } = request.under
  if (window.history.state?.back === fullPath) router.back()
  else router.replace(fullPath)
}

/**
 * Open a dialog record's full page; Cmd/Ctrl on the menu click opens it in a
 * new tab. True when it went to the page in this tab.
 */
export function openFullPage(router, doctype, name, event) {
  const route = getFullPageRoute(doctype, name)
  // a menu item's select event carries the click
  const click = event?.detail?.originalEvent || event
  if (click?.metaKey || click?.ctrlKey) {
    window.open(router.resolve(route).href, '_blank')
    return false
  }
  router.push(route)
  return true
}

export function announceRecordDialogWrite(doctype) {
  recordDialogWrite.value = { doctype }
}

/** Run `reload` after a dialog saves or deletes a `doctype` record, or any record without one. */
export function onRecordDialogWrite(doctype, reload) {
  watch(recordDialogWrite, (write) => {
    if (write && (!doctype || write.doctype === doctype)) reload()
  })
}
