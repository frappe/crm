import { getBuiltInPage } from '@/utils/doctypeRoutes'
import { defineStore } from 'pinia'
import { createResource } from 'frappe-ui'
import { reactive, ref } from 'vue'

export const viewsStore = defineStore('crm-views', (doctype) => {
  if (typeof doctype !== 'string') {
    doctype = null
  }

  let viewsByName = reactive({})
  let pinnedViews = ref([])
  let publicViews = ref([])
  let standardViews = ref({})
  // Keyed by route_name (e.g. 'Leads', 'Deals') so each doctype keeps its own default
  const defaultViews = reactive({})
  // A generic doctype's views have no route_name, so its default is keyed by dt
  const doctypeDefaultViews = reactive({})

  // Views
  const views = createResource({
    url: 'crm.api.lists.get_views',
    method: 'GET',
    params: { doctype: doctype || '' },
    cache: 'crm-views',
    initialData: [],
    auto: true,
    transform(views) {
      pinnedViews.value = []
      publicViews.value = []
      // Reset per-doctype defaults before repopulating
      Object.keys(defaultViews).forEach((k) => delete defaultViews[k])
      Object.keys(doctypeDefaultViews).forEach(
        (k) => delete doctypeDefaultViews[k],
      )
      for (let view of views) {
        viewsByName[view.name] = view
        view.type = view.type || 'list'
        if (view.pinned) {
          pinnedViews.value?.push(view)
        }
        if (view.public) {
          publicViews.value?.push(view)
        }
        if (view.is_standard && view.dt) {
          standardViews.value[view.dt + ' ' + view.type] = view
        }
        if (view.is_default && view.route_name) {
          defaultViews[view.route_name] = view
        } else if (view.is_default && view.dt) {
          doctypeDefaultViews[view.dt] = view
        }
      }
      return views
    },
  })

  const homeRoutePriority = [
    'Leads',
    'Deals',
    'Contacts',
    'Organizations',
    'Notes',
    'Tasks',
    'Call Logs',
  ]

  function getDefaultView(routeName = null) {
    if (routeName) return defaultViews[routeName] || null
    // an Inbox default opens the Inbox only, never the home page
    const candidates = [
      ...homeRoutePriority,
      ...Object.keys(defaultViews)
        .filter((r) => r !== 'Inbox')
        .sort(),
    ]
    const route = candidates.find((r) => defaultViews[r])
    return route ? defaultViews[route] : null
  }

  // a built-in page moved onto the generic pages keeps its views' route_name
  function getDoctypeDefaultView(doctype) {
    const routeName = getBuiltInPage(doctype)?.list
    return doctypeDefaultViews[doctype] || defaultViews[routeName] || null
  }

  function getView(view, type, doctype = null) {
    type = type || 'list'
    if (!view && doctype) {
      return standardViews.value[doctype + ' ' + type] || null
    }
    return viewsByName[view]
  }

  function getPinnedViews() {
    if (!pinnedViews.value?.length) return []
    return pinnedViews.value
  }

  function getPublicViews() {
    if (!publicViews.value?.length) return []
    return publicViews.value
  }

  async function reload() {
    await views.reload()
  }

  return {
    views,
    defaultViews,
    standardViews,
    getDefaultView,
    getDoctypeDefaultView,
    getPinnedViews,
    getPublicViews,
    reload,
    getView,
  }
})
