import { syncFiltersWithRoute } from '@/composables/genericListRoute'
import { isPhone } from '@/composables/phone'
import { sessionStore } from '@/stores/session'
import { viewsStore } from '@/stores/views'
import { getBuiltInPage } from '@/utils/doctypeRoutes'
import { getOrderBy, getSort } from '@/utils/genericList'
import {
  createListMemory,
  getBareLikeCondition,
  getCrmColumns,
  getExtraFields,
  getFilterDict,
  getKanbanData,
  getKanbanSettingsColumns,
  getLatestOnlyFetcher,
  getQueryFilters,
  getResponseState,
  getSavedViewState,
  getStoredPageSize,
  getWireFilters,
  resolveCurrentUser,
  storePageSize,
} from '@/utils/genericListView'
import {
  getFilterableFields,
  parseFilters,
  serializeFilters,
} from '@framework/ui/components/Filter'
import { call, createResource, frappeRequest, toast } from 'frappe-ui'
import { computed, reactive, ref, shallowRef, watch } from 'vue'

const SETTING_KEYS = [
  'columns',
  'groupByField',
  'columnField',
  'titleField',
  'cardFields',
  'kanbanColumns',
]
// the list counts up to this many records; the user can ask for the exact number
const COUNT_LIMIT = 1000
// survives the page's remount, so coming back draws the last rows at once
const listMemory = createListMemory()

/**
 * The generic list page's view: filters, sort and settings seeded from the open
 * view, sent to get_list_view / get_kanban_view on every change.
 * A standard view keeps its filters in the URL; a saved view holds them until saved.
 */
export function useGenericListView({
  doctype,
  viewType,
  viewName,
  meta,
  route,
  router,
}) {
  const isKanban = viewType === 'kanban'
  const { views, getView, reload: reloadViews } = viewsStore()

  const conditions = ref([])
  const sort = ref([])
  const settings = reactive(
    Object.fromEntries(SETTING_KEYS.map((k) => [k, null])),
  )
  const pageSize = ref(getStoredPageSize(doctype) || 20)
  const pageLength = ref(pageSize.value)
  // true from a load until the latest load ends; resource.loading turns false
  // as soon as any replaced load ends
  const loading = ref(false)
  const exactTotal = ref(null)
  const memoryKey = JSON.stringify([doctype, viewType, viewName])
  let scrollTopToRestore = null
  // the settings as the first response left them: what "modified" compares to
  const baseline = ref(null)
  const kanban = shallowRef(null)
  // the list's data and reload, as ListBulkActions reads them
  const listModel = reactive({ data: null, reload: load })

  const fields = computed(() => meta.value?.fields || [])
  const filters = computed(() =>
    getFilterDict(serializeFilters(conditions.value)),
  )
  const orderBy = computed(() => getOrderBy(sort.value) || null)
  const savedView = computed(() =>
    viewName ? getView(viewName) : getView(null, viewType, doctype),
  )
  const isModified = computed(
    () => !!viewName && !!baseline.value && baseline.value !== getViewKey(),
  )

  const scripts = createResource({
    url: 'crm.api.list_view.get_list_scripts',
    method: 'GET',
    params: { doctype },
    cache: ['crm-list-scripts', doctype],
    auto: !!doctype,
  })
  const resource = createResource({
    url: isKanban
      ? 'crm.api.list_view.get_kanban_view'
      : 'crm.api.list_view.get_list_view',
    makeParams: () => getParams(),
    // only the latest request's answer counts, success or error
    resourceFetcher: getLatestOnlyFetcher(frappeRequest),
    onSuccess: onResponse,
    // the page shows Not permitted itself
    onError: (error) =>
      error.exc_type !== 'PermissionError' &&
      toast.error(error.messages?.[0] || __('Could not load the list')),
  })

  // every change of the request loads again, once the view is seeded; a
  // column's width changes no record, so it loads nothing
  let seeded = false
  let loadedKey = null
  let hasLoaded = false
  let latestRequest = null
  const requestKey = computed(() => {
    const params = getParams()
    const columns = params.columns?.map((c) => ({ ...c, width: undefined }))
    return JSON.stringify({ ...params, columns })
  })
  watch(requestKey, (key) => seeded && key !== loadedKey && load())

  async function init() {
    await Promise.allSettled([views.promise, scripts.promise])
    seed()
    showRemembered()
    seeded = true
    load()
  }

  function load() {
    loadedKey = requestKey.value
    // the server stops on its own; abort only saves the wait for its answer
    if (hasLoaded) resource.abort()
    hasLoaded = true
    loading.value = true
    // a reload may follow a change to the records; ask for the exact total again
    exactTotal.value = null
    // onError and resource.error already handle a failed load
    const request = resource.reload().catch(() => {})
    latestRequest = request
    request.then(() => request === latestRequest && (loading.value = false))
  }

  /** The last answer for these filters, drawn until the load refreshes it. */
  function showRemembered() {
    const entry = listMemory.get(memoryKey)
    if (!entry || entry.filters !== JSON.stringify(filters.value)) return
    if (entry.pageLength) pageLength.value = entry.pageLength
    scrollTopToRestore = entry.scrollTop
    resource.setData(entry.data)
    onResponse(entry.data)
  }

  function remember(data) {
    const params = resource.params || {}
    listMemory.set(memoryKey, {
      filters: JSON.stringify(params.filters || {}),
      pageLength: params.page_length,
      data,
      scrollTop: null,
    })
  }

  /** Where the rows were scrolled to, kept with the last answer for the next visit. */
  function saveScrollTop(scrollTop) {
    const entry = listMemory.get(memoryKey)
    if (entry) entry.scrollTop = scrollTop
  }

  /** The scroll position to put back once the remembered rows render, given once. */
  function takeScrollTop() {
    const scrollTop = scrollTopToRestore
    scrollTopToRestore = null
    return scrollTop
  }

  async function getExactTotal() {
    const key = JSON.stringify(filters.value)
    const total = await call('frappe.client.get_count', {
      doctype,
      filters: resolveCurrentUser(filters.value, sessionStore().user),
    })
    if (key === JSON.stringify(filters.value)) exactTotal.value = total
  }

  // the exact total stands until the filters change
  watch(
    () => JSON.stringify(filters.value),
    () => (exactTotal.value = null),
  )

  function getParams() {
    const common = {
      doctype,
      filters: filters.value,
      order_by: orderBy.value,
      view_name: viewName || null,
    }
    if (isKanban) {
      return {
        ...common,
        column_field: settings.columnField,
        title_field: settings.titleField,
        card_fields: settings.cardFields,
        kanban_columns: settings.kanbanColumns,
      }
    }
    return {
      ...common,
      page_length: pageLength.value,
      // the phone list shows no capped total; a loaded page past the cap keeps its count
      count_limit: isPhone.value ? 0 : Math.max(COUNT_LIMIT, pageLength.value),
      view_type: viewType,
      group_by_field: viewType === 'group_by' ? settings.groupByField : null,
      columns: settings.columns,
      fields: getExtraFields(meta.value),
    }
  }

  function seed() {
    const state = getSavedViewState(savedView.value)
    setFilters(viewName ? state.filters : getQueryFilters(route.query))
    sort.value = state.orderBy ? getSort(state.orderBy) : []
    for (const key of SETTING_KEYS) settings[key] = state[key] ?? null
    baseline.value = null
  }

  function onResponse(data) {
    if (data !== listMemory.get(memoryKey)?.data) remember(data)
    // the defaults the server filled in are what it just answered
    if (fillFromResponse(getResponseState(data))) loadedKey = requestKey.value
    if (!baseline.value) baseline.value = getViewKey()
    if (isKanban) {
      kanban.value = { data: getKanbanData(data, settings.kanbanColumns || []) }
      return
    }
    listModel.data = { ...data, list_script: scripts.data?.list_script }
  }

  // where the client sent nothing the server picked a default; keep it
  function fillFromResponse(state) {
    let filled = false
    if (!sort.value.length && state.orderBy) {
      sort.value = getSort(state.orderBy)
      filled = true
    }
    for (const key of SETTING_KEYS) {
      if (settings[key] != null || state[key] == null) continue
      settings[key] =
        key === 'columns' ? getCrmColumns(state[key], fields.value) : state[key]
      filled = true
    }
    return filled
  }

  function setFilters(dict) {
    const filterFields = getFilterableFields(fields.value, doctype)
    const wire = getWireFilters(dict, fields.value)
    conditions.value = parseFilters(filterFields, wire).map(
      getBareLikeCondition,
    )
  }

  /** The saved settings as one string; a standard view's filters are not part of it. */
  function getSettingsKey() {
    return JSON.stringify([
      orderBy.value,
      ...SETTING_KEYS.filter((k) => k !== 'kanbanColumns').map(
        (k) => settings[k],
      ),
      getKanbanSettingsColumns(settings.kanbanColumns || []),
    ])
  }

  function getViewKey() {
    return JSON.stringify([viewName ? filters.value : {}, getSettingsKey()])
  }

  function getViewPayload() {
    const columns = settings.columns || []
    const rows = [
      'name',
      ...columns.map((c) => c.key),
      ...getExtraFields(meta.value),
    ]
    return {
      doctype,
      type: viewType,
      // a moved built-in page's route name, so its old views keep matching
      route_name: getBuiltInPage(doctype)?.list || '',
      filters: viewName ? filters.value : {},
      order_by: orderBy.value,
      group_by_field: settings.groupByField,
      column_field: settings.columnField,
      title_field: settings.titleField,
      kanban_fields: settings.cardFields || [],
      kanban_columns: getKanbanSettingsColumns(settings.kanbanColumns || []),
      columns,
      rows: [...new Set(rows)],
      load_default_columns: false,
    }
  }

  /** What Create View saves: the open view as shown, a standard view's URL filters too. */
  function getNewViewPayload() {
    return { ...getViewPayload(), filters: filters.value }
  }

  // a standard view saves each change of its settings at once, one save after
  // another, so two quick changes never create two standard views
  let standardSave = Promise.resolve()
  watch(getSettingsKey, () => {
    if (viewName || !baseline.value || baseline.value === getViewKey()) return
    baseline.value = getViewKey()
    standardSave = standardSave.then(saveStandardView)
  })

  async function saveStandardView() {
    try {
      await call(
        'crm.fcrm.doctype.crm_view_settings.crm_view_settings.create_or_update_standard_view',
        { view: { ...getViewPayload(), label: savedView.value?.label } },
      )
      await reloadViews()
    } catch (error) {
      toast.error(error.messages?.[0] || __('Could not save the view'))
    }
  }

  async function saveView() {
    // group_by_settings belongs to ViewControls; send it back untouched
    const { name, label, icon, group_by_settings } = savedView.value
    await call('crm.fcrm.doctype.crm_view_settings.crm_view_settings.update', {
      view: { ...getViewPayload(), name, label, icon, group_by_settings },
    })
    await reloadViews()
    baseline.value = getViewKey()
  }

  if (!viewName) syncFiltersWithRoute({ filters, setFilters, route, router })

  /** A clicked cell narrows the list to its value; a clicked value again clears it. */
  function filterBy(fieldname, value) {
    const dict = { ...filters.value }
    if (value == null || value === '' || dict[fieldname] === value) {
      delete dict[fieldname]
    } else {
      dict[fieldname] = value
    }
    setFilters(dict)
  }

  function loadMore() {
    pageLength.value += pageSize.value
  }

  function setPageSize(size) {
    pageSize.value = size
    pageLength.value = size
    storePageSize(doctype, size)
  }

  function clearFilters() {
    setFilters({})
  }

  /** The Group by field, or the Kanban column field with its columns left to the server. */
  function setSplitField(fieldname) {
    if (!isKanban) {
      settings.groupByField = fieldname
      return
    }
    if (settings.columnField === fieldname) return
    settings.columnField = fieldname
    settings.kanbanColumns = null
  }

  return {
    doctype,
    resource,
    listModel,
    kanban,
    conditions,
    sort,
    settings,
    filters,
    orderBy,
    pageSize,
    loading,
    exactTotal,
    savedView,
    isModified,
    init,
    load,
    seed,
    saveView,
    getViewPayload,
    getNewViewPayload,
    filterBy,
    clearFilters,
    getExactTotal,
    saveScrollTop,
    takeScrollTop,
    loadMore,
    setPageSize,
    setSplitField,
    getParams,
  }
}
