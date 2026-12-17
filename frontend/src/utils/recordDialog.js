// A record of a doctype whose views.json says `"record": "dialog"` opens in a
// dialog over the page it was opened on. Over its own list its address is its
// own, such as /tasks/<name>. Over any other page that page keeps its URL and
// the dialog lives in its hash, "#tasks/<name>", so a reload reopens both.
// `?standard=1` on the address, or after the hash, draws the dialog's standard
// body where an app's page replaces it (views.json "body").
import { toast } from 'frappe-ui'
import pageRoutes from '../../../crm/api/page_routes.json'
import {
  BUILT_IN_PAGES,
  getDoctypeNoun,
  getDoctypeRoute,
  getFullPageRoute,
  getRouteRecord,
  getStandardRoute,
  STANDARD_PAGE_QUERY,
} from '@/utils/doctypeRoutes'
import { isStandardRoute } from '@/pageFiles/pages'
import { isDialogRecord } from '@/pageFiles/views'
import { shallowRef, watch } from 'vue'
import { START_LOCATION } from 'vue-router'

/**
 * The record open in the dialog: `{ doctype, name, standard, path, under, pageLoad }`.
 * `standard`: the address asks for the standard body (`?standard=1`).
 * `path` is the URL that holds it open; `under` is the list under a record
 * address, and null for a hash, whose route is the page under it. `pageLoad`:
 * the page was loaded at that URL, so the page under it shows its own
 * skeleton while the dialog waits for its record.
 */
export const recordDialog = shallowRef(null)

/** The last record a dialog saved or deleted, as `{ doctype }`. */
export const recordDialogWrite = shallowRef(null)

// a direct load shows the list first; the record's address comes after it
let pendingPath = null
let isLoadingPath = false

/** The dialog record a route opens, as `{ doctype, name }`, or null. */
export function getDialogRecord(route) {
  const record = getRouteRecord(route)
  return record && isDialogRecord(record.doctype) ? record : null
}

/**
 * The dialog record a hash such as "#tasks/<name>" opens, as `{ doctype,
 * name, standard }`, or null. "#tasks/<name>?standard=1" asks for the standard body.
 */
export function parseRecordDialogHash(hash) {
  const [address, search = ''] = (hash || '').replace(/^#/, '').split('?')
  const [word, ...rest] = address.split('/')
  const doctype = Object.keys(pageRoutes.built_in_pages).find(
    (doctype) =>
      pageRoutes.built_in_pages[doctype].form === word &&
      isDialogRecord(doctype),
  )
  if (!doctype || !rest.length || !rest.join('/')) return null
  try {
    const name = decodeURIComponent(rest.join('/'))
    const standard =
      new URLSearchParams(search).get(STANDARD_PAGE_QUERY) === '1'
    return { doctype, name, standard }
  } catch {
    return null
  }
}

/** The hash that opens a record's dialog over any page: its address's words; `standard` adds `?standard=1`. */
export function getRecordDialogHash(doctype, name, standard = false) {
  const word = pageRoutes.built_in_pages[doctype].form
  const search = standard ? `?${STANDARD_PAGE_QUERY}=1` : ''
  return `#${word}/${encodeURIComponent(name)}${search}`
}

/** The dialog record a route holds open, by its address or its hash, or null. */
export function getOpenedRecord(route) {
  return getDialogRecord(route) || parseRecordDialogHash(route.hash)
}

/**
 * The router's redirect, if any: an old `?open=<name>` list link goes to the
 * record's address, and a direct load of that address to its list first. A
 * record address opened over any page but its list becomes that page's hash.
 */
export function getRecordDialogRedirect(to, from) {
  const opened = getOpenLinkRoute(to)
  if (opened) return { ...opened, replace: true }
  const record = getDialogRecord(to)
  if (!record) return null
  if (from === START_LOCATION) {
    pendingPath = to.fullPath
    return { ...getDoctypeRoute(record.doctype), replace: true }
  }
  const page = getDialogRecord(from) ? recordDialog.value?.under : from
  if (!page || page.name === BUILT_IN_PAGES[record.doctype].list) return null
  const hash = getRecordDialogHash(
    record.doctype,
    record.name,
    isStandardRoute(to),
  )
  return { path: page.path, query: page.query, hash }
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
    isLoadingPath = true
    return void router.push(path)
  }
  const pageLoad = isLoadingPath || from === START_LOCATION
  isLoadingPath = false
  const record = getDialogRecord(to)
  if (record) {
    const under = getDialogRecord(from)
      ? recordDialog.value?.under ||
        router.resolve(getDoctypeRoute(record.doctype))
      : withoutDialogHash(router, from)
    const standard = isStandardRoute(to)
    recordDialog.value = {
      ...record,
      standard,
      path: to.fullPath,
      under,
      pageLoad,
    }
    return
  }
  const hashed = parseRecordDialogHash(to.hash)
  recordDialog.value = hashed
    ? { ...hashed, path: to.fullPath, under: null, pageLoad }
    : null
}

function withoutDialogHash(router, route) {
  if (!parseRecordDialogHash(route.hash)) return route
  return router.resolve({ path: route.path, query: route.query })
}

/** Close `request`'s dialog: back to the page under it, by Back when that is the entry before. */
export function closeRecordDialog(router, request) {
  if (!request || recordDialog.value !== request) return
  if (request.under) {
    const { fullPath } = request.under
    if (window.history.state?.back === fullPath) router.back()
    else router.replace(fullPath)
    return
  }
  const { path, query, fullPath } = router.currentRoute.value
  const [backPath, backHash] = (window.history.state?.back || '').split('#')
  const isPageBefore =
    backPath === fullPath.split('#')[0] &&
    !parseRecordDialogHash(backHash && `#${backHash}`)
  if (isPageBefore) router.back()
  else router.replace({ path, query, hash: '' })
}

/** Draw `request`'s dialog with its standard body: the same address with `?standard=1`, in place of this one. */
export function openStandardRecordDialog(router, request) {
  if (request.under) {
    const route = router.resolve(request.path)
    return router.replace(getStandardRoute(route))
  }
  const { path, query } = router.currentRoute.value
  const hash = getRecordDialogHash(request.doctype, request.name, true)
  return router.replace({ path, query, hash })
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

/**
 * Create a `doctype` record in its create form over the page, with
 * `defaults` filled. The page stays; for a dialog record a toast opens the
 * new record. `afterInsert(doc)` runs once it is saved.
 */
export async function createInDialog(
  doctype,
  defaults = {},
  afterInsert = null,
) {
  // loaded on use: the page script engine imports the router, which imports this
  const { createRecord } = await import('@/utils/createRecord')
  return createRecord(doctype, defaults, (created) => {
    showCreated(doctype, created)
    afterInsert?.(created)
  })
}

// a record that opens in a dialog is created from where the user is: the page
// under it reloads, and Open shows it
function showCreated(doctype, created) {
  if (!isDialogRecord(doctype) || !created?.name) return
  announceRecordDialogWrite(doctype)
  toast.success(__('{0} created', [getDoctypeNoun(doctype)]), {
    action: {
      label: __('Open'),
      onClick: async () => {
        const { default: router } = await import('@/router')
        router.push(getDoctypeRoute(doctype, created.name))
      },
    },
  })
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
