import { createRouter, createWebHistory, START_LOCATION } from 'vue-router'
import { usersStore } from '@/stores/users'
import { sessionStore } from '@/stores/session'
import { viewsStore } from '@/stores/views'
import { getLandingPage, landingRoute, viewRoute } from '@/utils/landingPage'
import { getInboxViewRoute } from '@/utils/inbox'
import {
  BUILT_IN_PAGES,
  STANDARD_VIEW_TYPES,
  getDoctypeFromSlug,
  getDoctypeRoute,
  isPageWord,
  setPageRoutes,
} from '@/utils/doctypeRoutes'
import { getDefaultViewType, getViewTypes } from '@/pageFiles/views'
import { withLayerHash } from '@/utils/layerHash'
import { hasChatPage } from '@/utils/chat'
import { failStartup } from '@/utils/startup'
import {
  afterRecordDialogNavigation,
  getRecordDialogRedirect,
} from '@/utils/recordDialog'

let setupChecked = false

const isMobileView = () => window.innerWidth < 768

// sent with the page boot, so the redirect needs no request and nothing renders first
function needsSetup() {
  return Boolean(window.crm_setup_pending)
}

function getSetupRedirect(to) {
  if (to.name === 'Setup') {
    // landing on Setup counts as the check, so "Finish later" can leave it
    setupChecked = true
    // a completed Flow setup with steps left opens again from Home's setup line
    return needsSetup() || window.flow_setup_eligible ? null : { name: 'Home' }
  }
  if (setupChecked) return null
  setupChecked = true
  return needsSetup() ? { name: 'Setup' } : null
}

// a standard view's filters live in the query; only the open view remounts a list
function getListViewKey(route) {
  return `${route.path}?view=${route.query.view ?? ''}`
}

// A note, task or call log opens in a dialog over the page it was opened on
// (utils/recordDialog): its list renders only when nothing is under it. Its
// full record page is <address>/page. `list` is the list route's component and props.
function dialogRecordRoutes(word, name, param, doctype, list) {
  return [
    { path: `/${word}/:${param}`, name, ...list },
    {
      path: `/${word}/:${param}/page`,
      name: `${name} Page`, // BUILT_IN_PAGES' fullPage
      component: () => import('@/pages/GenericRecord.vue'),
      props: (route) => ({ doctype, name: route.params[param] }),
    },
  ]
}

const routes = [
  {
    path: '/',
    name: 'Home',
    component: () => import('@/pages/Home.vue'),
  },
  {
    path: '/notifications',
    name: 'Notifications',
    component: () => import('@/pages/MobileNotification.vue'),
  },
  // the folder and the open item are in the path (/inbox/snoozed/<item>,
  // /inbox/unmatched/<item>), scope, user, channel, unread and a saved view in
  // the query (?scope=user&user=<id>&channel=WhatsApp); one key keeps the page
  // mounted while they change
  {
    path: '/inbox/:folder(snoozed|done|unmatched)?/:item?',
    name: 'Inbox',
    component: () => import('@/pages/Inbox.vue'),
    meta: { viewKey: 'inbox' },
    beforeEnter: getInboxDefaultViewRedirect,
  },
  {
    path: '/dashboard',
    name: 'Dashboard',
    component: () => import('@/pages/Dashboard.vue'),
  },
  // the Leads and Deals lists are the generic list page; the routes keep their
  // names and paths, so saved views, landing pages and links still find them
  {
    alias: '/leads',
    path: '/leads/view/:viewType?',
    name: 'Leads',
    component: () => import('@/pages/GenericListRoute.vue'),
    props: { doctype: 'CRM Lead' },
    meta: { viewKey: getListViewKey },
  },
  // the Lead and Deal record pages are the generic one; the routes keep their names and paths
  {
    path: '/leads/:leadId',
    name: 'Lead',
    component: () => import('@/pages/GenericRecord.vue'),
    props: (route) => ({ doctype: 'CRM Lead', name: route.params.leadId }),
  },
  {
    alias: '/deals',
    path: '/deals/view/:viewType?',
    name: 'Deals',
    component: () => import('@/pages/GenericListRoute.vue'),
    props: { doctype: 'CRM Deal' },
    meta: { viewKey: getListViewKey },
  },
  {
    path: '/deals/:dealId',
    name: 'Deal',
    component: () => import('@/pages/GenericRecord.vue'),
    props: (route) => ({ doctype: 'CRM Deal', name: route.params.dealId }),
  },
  // the Notes list is the generic list page; it opens on Cards (views.json)
  {
    alias: '/notes',
    path: '/notes/view/:viewType?',
    name: 'Notes',
    component: () => import('@/pages/GenericListRoute.vue'),
    props: { doctype: 'FCRM Note' },
    meta: { viewKey: getListViewKey },
  },
  ...dialogRecordRoutes('notes', 'Note', 'noteId', 'FCRM Note', {
    component: () => import('@/pages/GenericListRoute.vue'),
    props: { doctype: 'FCRM Note' },
  }),
  // the Tasks list is the generic list page, as Leads and Deals are
  {
    alias: '/tasks',
    path: '/tasks/view/:viewType?',
    name: 'Tasks',
    component: () => import('@/pages/GenericListRoute.vue'),
    props: { doctype: 'CRM Task' },
    meta: { viewKey: getListViewKey },
  },
  ...dialogRecordRoutes('tasks', 'Task', 'taskId', 'CRM Task', {
    component: () => import('@/pages/GenericListRoute.vue'),
    props: { doctype: 'CRM Task' },
  }),
  // Contact and CRM Organization moved onto the generic pages; their routes keep
  // their names and paths, so saved views, landing pages and links still find them
  {
    alias: '/contacts',
    path: '/contacts/view/:viewType?',
    name: 'Contacts',
    component: () => import('@/pages/GenericListRoute.vue'),
    props: { doctype: 'Contact' },
    meta: { viewKey: getListViewKey },
  },
  {
    path: '/contacts/:contactId',
    name: 'Contact',
    component: () => import('@/pages/GenericRecord.vue'),
    props: (route) => ({ doctype: 'Contact', name: route.params.contactId }),
  },
  {
    alias: '/organizations',
    path: '/organizations/view/:viewType?',
    name: 'Organizations',
    component: () => import('@/pages/GenericListRoute.vue'),
    props: { doctype: 'CRM Organization' },
    meta: { viewKey: getListViewKey },
  },
  {
    path: '/organizations/:organizationId',
    name: 'Organization',
    component: () => import('@/pages/GenericRecord.vue'),
    props: (route) => ({
      doctype: 'CRM Organization',
      name: route.params.organizationId,
    }),
  },
  // the Call Logs list is the generic list page
  {
    alias: '/call-logs',
    path: '/call-logs/view/:viewType?',
    name: 'Call Logs',
    component: () => import('@/pages/GenericListRoute.vue'),
    props: { doctype: 'CRM Call Log' },
    meta: { viewKey: getListViewKey },
  },
  ...dialogRecordRoutes('call-logs', 'Call Log', 'callLogId', 'CRM Call Log', {
    component: () => import('@/pages/GenericListRoute.vue'),
    props: { doctype: 'CRM Call Log' },
  }),
  // the Data Imports list is the generic list page; a row opens the wizard page
  {
    alias: '/data-import',
    path: '/data-import/view/:viewType?',
    name: 'Data Imports',
    component: () => import('@/pages/GenericListRoute.vue'),
    props: { doctype: 'Data Import' },
    meta: { viewKey: getListViewKey },
  },
  {
    path: '/calendar',
    name: 'Calendar',
    component: () => import('@/pages/Calendar.vue'),
  },
  // one page across these routes, so an import stays open when its URL changes
  // after the first save
  {
    path: '/data-import/doctype/:doctype?',
    name: 'NewDataImport',
    component: () => import('@/pages/DataImport.vue'),
    meta: { viewKey: 'data-import' },
  },
  {
    path: '/data-import/:importName',
    name: 'DataImport',
    component: () => import('@/pages/DataImport.vue'),
    meta: { viewKey: 'data-import' },
  },
  // one page across chats, so Flow's chat stays mounted when the chat changes
  {
    path: '/chat/:session?',
    name: 'Chat',
    component: () => import('@/pages/Chat.vue'),
    meta: { viewKey: 'chat' },
  },
  {
    // Pages win their words; a doctype whose slug is one also opens under
    // /app/. The view type is required, so /<slug>/view is a record named "view".
    alias: ['/:slug', '/app/:slug', '/app/:slug/view/:viewType'],
    path: '/:slug/view/:viewType',
    name: 'Generic List',
    component: () => import('@/pages/GenericListRoute.vue'),
    props: (route) => ({ slug: route.params.slug }),
    meta: { viewKey: getListViewKey },
  },
  {
    alias: '/app/:slug/:name',
    path: '/:slug/:name',
    name: 'Generic Record',
    component: () => import('@/pages/GenericRecord.vue'),
    props: (route) => ({ slug: route.params.slug, name: route.params.name }),
  },
  {
    path: '/welcome',
    name: 'Welcome',
    component: () => import('@/pages/Welcome.vue'),
  },
  {
    path: '/setup',
    name: 'Setup',
    component: () => import('@/pages/SetupEntry.vue'),
  },
  {
    path: '/:invalidpath(.*)*',
    name: 'Invalid Page',
    component: () => import('@/pages/InvalidPage.vue'),
  },
  {
    path: '/not-permitted',
    name: 'Not Permitted',
    component: () => import('@/pages/NotPermitted.vue'),
  },
]

setPageRoutes(routes)

async function mobileHomeRoute() {
  const { views, getDefaultView } = viewsStore()
  await views.promise

  const defaultView = getDefaultView()
  return (defaultView && viewRoute(defaultView)) || { name: 'Leads' }
}

// the bare Inbox, entered from another page, opens the user's default saved view
// (inside the Inbox, picking Assigned to me must not bring it back)
export async function getInboxDefaultViewRedirect(to) {
  if (Object.keys(to.query).length || to.params.item) return
  const { views, getDefaultView } = viewsStore()
  await views.promise
  const view = getDefaultView('Inbox')
  if (!view || view.is_standard) return
  const { query } = getInboxViewRoute(view)
  return { name: to.name, params: to.params, query, replace: true }
}

async function landingPageRoute() {
  const page = getLandingPage()
  if (page === 'Home') return null

  const { views } = viewsStore()
  await views.promise
  return landingRoute(page, views.data, (name) => router.hasRoute(name))
}

const BUILT_IN_LIST_DOCTYPES = Object.fromEntries(
  Object.entries(BUILT_IN_PAGES).map(([doctype, page]) => [page.list, doctype]),
)

// Sends a built-in doctype to its own page and a generic one to its one
// address (/<slug>, or /app/<slug> when a page has the word); a slug with no
// doctype renders Invalid Page itself.
export async function getGenericRouteRedirect(to) {
  const doctype = getDoctypeFromSlug(to.params.slug)
  if (!doctype) return
  const isPrefixed = to.path.startsWith('/app/')
  if (
    Object.hasOwn(BUILT_IN_PAGES, doctype) ||
    isPrefixed !== isPageWord(to.params.slug)
  ) {
    const route = getDoctypeRoute(doctype, to.params.name ?? null, {
      viewType: to.params.viewType,
      view: to.query.view,
    })
    return { ...route, query: { ...to.query, ...route.query }, replace: true }
  }
  if (to.name === 'Generic List') {
    return to.query.view
      ? getSavedViewRedirect(to, doctype)
      : getListViewRedirect(to, doctype)
  }
}

// Opens a saved view under its own view type; an unknown view drops to the list.
export async function getSavedViewRedirect(to, doctype) {
  const { views, reload } = viewsStore()
  await views.promise
  const findView = () =>
    views.data?.find(
      (v) =>
        // names are autoincrement numbers; the query holds a string
        String(v.name) === to.query.view && v.dt === doctype && !v.is_standard,
    )
  // the views list may come from the cache, older than a view just shared
  let view = findView()
  if (!view) {
    await reload()
    view = findView()
  }
  const viewType = view?.type || 'list'
  if (view && to.params.viewType === viewType) return
  const query = { ...to.query }
  if (!view) delete query.view
  return {
    ...getDoctypeRoute(doctype, null, { viewType }),
    query,
    replace: true,
  }
}

// Sends a list URL with no view type to the user's default view, and a view
// name or label in the view type's place to that view.
export async function getListViewRedirect(to, doctype) {
  const { views, standardViews, getDefaultView, getDoctypeDefaultView } =
    viewsStore()
  await views.promise

  const viewType = to.params?.viewType ?? ''
  const listRoute = (type, query = to.query) =>
    to.name === 'Generic List'
      ? { ...getDoctypeRoute(doctype, null, { viewType: type }), query }
      : { name: to.name, params: { ...to.params, viewType: type }, query }

  if (!viewType) {
    const defaultView = Object.hasOwn(BUILT_IN_PAGES, doctype)
      ? getDefaultView(to.name)
      : getDoctypeDefaultView(doctype)
    if (defaultView?.name && !defaultView.is_standard) {
      return listRoute(defaultView.type || 'list', {
        ...to.query,
        view: defaultView.name,
      })
    }
    const standardDefault = STANDARD_VIEW_TYPES.find(
      (type) => standardViews.value?.[doctype + ' ' + type]?.is_default,
    )
    // the user's own default wins over the doctype's (its views.json)
    return listRoute(
      standardDefault || defaultView?.type || getDefaultViewType(doctype),
    )
  }

  // a view type the doctype does not offer, such as cards on Leads
  if (
    STANDARD_VIEW_TYPES.includes(viewType) &&
    !getViewTypes(doctype).includes(viewType)
  ) {
    return listRoute(getDefaultViewType(doctype))
  }

  if (!STANDARD_VIEW_TYPES.includes(viewType)) {
    const view = views.data?.find(
      (v) => v.dt === doctype && (v.name == viewType || v.label === viewType),
    )
    if (!view) return listRoute('list')
    return listRoute(view.type || 'list', { ...to.query, view: view.name })
  }
}

let router = createRouter({
  history: createWebHistory('/crm'),
  routes,
})

router.onError((error, to, from) => {
  if (from === START_LOCATION) failStartup(error)
})

// a page script changed since this tab loaded: the next page reloads once its URL is in place
let pageScriptsChanged = false

/** A page script was saved: the next page this tab opens loads it. */
export function reloadOnNextPage() {
  pageScriptsChanged = true
}

// a tab keeps a record's scripts once built; a record with unsaved changes holds the reload off
async function reloadForChangedScripts(to, from, failure) {
  if (!pageScriptsChanged || failure || from === START_LOCATION) return
  if (to.path === from.path) return
  const { hasUnsavedDocuments } = await import('@/data/document')
  if (!hasUnsavedDocuments()) window.location.reload()
}

router.beforeEach(async (to, from, routerNext) => {
  const next = (redirect) => routerNext(withLayerHash(to, redirect))
  router.previousRoute = from

  const { isLoggedIn } = sessionStore()
  const { users, isCrmUser } = usersStore()
  let dialogRedirect

  if (isLoggedIn) {
    const redirect = getSetupRedirect(to)
    if (redirect) return next(redirect)
  }

  // the page boot usually answers this; wait for the list only when it does not
  if (isLoggedIn && !users.fetched && !isCrmUser()) {
    try {
      await users.promise
    } catch (error) {
      console.error('Error loading users', error)
      if (error?.exc_type !== 'PermissionError') {
        if (from === START_LOCATION) failStartup(error)
        return next(false)
      }
    }
  }

  if (isLoggedIn && to.name !== 'Not Permitted' && !isCrmUser()) {
    next({ name: 'Not Permitted' })
  } else if (to.name === 'Not Permitted' && isLoggedIn && isCrmUser()) {
    next({ name: 'Home' })
  } else if (
    to.name === 'Home' &&
    isLoggedIn &&
    isMobileView() &&
    from === START_LOCATION
  ) {
    // a phone opens on its default view; Home is a page in its Menu
    next(await mobileHomeRoute())
  } else if (to.name === 'Home' && isLoggedIn && from === START_LOCATION) {
    const landing = await landingPageRoute()
    if (landing) next(landing)
    else next()
  } else if (!isLoggedIn) {
    window.location.href = '/login?redirect-to=/crm'
    next(false)
  } else if (to.name === 'Chat' && !hasChatPage()) {
    next({ name: 'Home' })
  } else if (to.matched.length === 0) {
    next({ name: 'Invalid Page' })
  } else if ((dialogRedirect = getRecordDialogRedirect(to, from))) {
    next(dialogRedirect)
  } else if (['Generic List', 'Generic Record'].includes(to.name)) {
    next(await getGenericRouteRedirect(to))
  } else if (
    Object.hasOwn(BUILT_IN_LIST_DOCTYPES, to.name) &&
    !to.query?.view
  ) {
    next(await getListViewRedirect(to, BUILT_IN_LIST_DOCTYPES[to.name]))
  } else {
    next()
  }
})

router.afterEach((to, from, failure) => {
  afterRecordDialogNavigation(router, to, from, failure)
  reloadForChangedScripts(to, from, failure)
})

export default router
