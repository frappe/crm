import { syncFiltersWithRoute } from '@/composables/genericListRoute'
import { takeGroupByRequest } from '@/composables/groupByRequest'
import { isPhone } from '@/composables/phone'
import { trackCachedList } from '@/data/listCache'
import { sessionStore } from '@/stores/session'
import { viewsStore } from '@/stores/views'
import { CARDS_PAGE_SIZES } from '@/utils/cards'
import { getBuiltInPage } from '@/utils/doctypeRoutes'
import { getOrderBy, getSort } from '@/utils/genericList'
import { getKanbanExtraFields } from '@/utils/kanbanCard'
import {
  getBareLikeCondition,
  getCrmColumns,
  getExtraFields,
  getFilterDict,
  getKanbanData,
  getKanbanSettingsColumns,
  getLatestOnlyFetcher,
  getPagedListFetcher,
  getQueryFilters,
  getResponseState,
  getSavedViewState,
  getStoredPageSize,
  getWireFilters,
  isSameFilter,
  resolveCurrentUser,
  storePageSize,
} from '@/utils/genericListView'
import {
  getFilterableFields,
  parseFilters,
  serializeFilters,
} from '@framework/ui/components/Filter'
import { call, createResource, frappeRequest, toast } from 'frappe-ui'
import { computed, onScopeDispose, reactive, ref, shallowRef, watch } from 'vue'

const SETTING_KEYS = [
  'columns',
  'groupByField',
  'columnField',
  'titleField',
  'cardFields',
  'kanbanColumns',
  'groupBySettings',
]
// the list counts up to this many records; the user can ask for the exact number
const COUNT_LIMIT = 1000
// where each list was scrolled when a record opened from it, for this tab only
const scrollTops = new Map()

/**
 * The generic list page's view: filters, sort and settings seeded from the open
 * view, sent to get_list_view / get_kanban_view on every change.
 * A standard view saves its filters for the user at once and shows them in the
 * URL; a URL with no filters opens it with the saved ones. A saved view holds
 * its filters until saved.
 * `extraFilters` (a page filter, the list's switches) go to the server with the
 * user's filters but are never shown, saved or put in the URL; the page
 * filter's own URL keys are `pageQueryKeys`. `fetchFields` are fields the
 * rows load besides their columns: the list script's `fetch`.
 */
export function useGenericListView({
  doctype,
  viewType,
  viewName,
  meta,
  route,
  router,
  extraFilters = computed(() => ({})),
  fetchFields = computed(() => []),
  pageQueryKeys = [],
}) {
  const isKanban = viewType === 'kanban'
  const { views, getView, reload: reloadViews } = viewsStore()

  const conditions = ref([])
  const sort = ref([])
  const settings = reactive(
    Object.fromEntries(SETTING_KEYS.map((k) => [k, null])),
  )
  // a Cards view offers fewer rows a page: a card's body is a long field
  const maxPageSize =
    viewType === 'cards' ? Math.max(...CARDS_PAGE_SIZES) : Infinity
  const pageSize = ref(Math.min(getStoredPageSize(doctype) || 20, maxPageSize))
  const pageLength = ref(pageSize.value)
  // true from a load until the latest load ends; resource.loading turns false
  // as soon as any replaced load ends
  const loading = ref(false)
  const exactTotal = ref(null)
  // this page's answer; the shared resource may hold rows for other filters
  const data = shallowRef(null)
  const error = shallowRef(null)
  const listKey = ['crm-generic-list', doctype, viewType, viewName || null]
  let scrollTopToRestore = null
  // the settings as the first response left them: what "modified" compares to
  const baseline = ref(null)
  const kanban = shallowRef(null)
  // the list's data and reload, as ListBulkActions reads them
  const listModel = reactive({ data: null, reload: load })

  const fields = computed(() => meta.value?.fields || [])
  // the user's own filters: the chips, a standard view's URL, a saved view
  const userFilters = computed(() =>
    getFilterDict(serializeFilters(conditions.value)),
  )
  // what the server gets for the rows, counts, export and breakdown
  const filters = computed(() => ({
    ...extraFilters.value,
    ...userFilters.value,
  }))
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
  // one resource per view, kept in IndexedDB: a reload or a new tab draws the
  // last rows at once. frappe-ui returns the first mount's resource for a key,
  // so this mount's callbacks go with each fetch, not in these options.
  const resource = createResource({
    url: isKanban
      ? 'crm.api.list_view.get_kanban_view'
      : 'crm.api.list_view.get_list_view',
    cache: listKey,
    // only the latest request's answer counts, success or error
    resourceFetcher: getLatestOnlyFetcher(getPagedListFetcher(frappeRequest)),
  })
  trackCachedList(doctype, listKey)

  // every change of the request loads again, once the view is seeded; a
  // column's width changes no record, so it loads nothing
  let seeded = false
  let loadedKey = null
  let hasLoaded = false
  let latestRequest = null
  // set by this page's first answer; until then the cached rows may be drawn
  let answered = false
  let stopCached = null
  // init() may run from a watcher, outside this page's scope
  onScopeDispose(() => stopCached?.(), true)
  const requestKey = computed(() => {
    const params = getParams()
    const columns = params.columns?.map((c) => ({ ...c, width: undefined }))
    return JSON.stringify({ ...params, columns })
  })
  watch(requestKey, (key) => seeded && key !== loadedKey && load())

  /**
   * Draw the cached rows, then load once `ready` (the list script) settles:
   * its switches and fetch fields go in the first request.
   */
  async function init(ready) {
    // after a reload the cached rows come from IndexedDB a moment later; a
    // script's switch filters come later too
    stopCached = watch(
      [() => resource.data, savedView, () => JSON.stringify(filters.value)],
      showCached,
      { immediate: true },
    )
    await Promise.allSettled([views.promise, scripts.promise, ready])
    seed()
    // the drawn rows keep their columns until the refresh answers
    if (data.value) onResponse(data.value)
    seeded = true
    load()
  }

  function load() {
    loadedKey = requestKey.value
    // the server stops on its own; abort only saves the wait for its answer
    if (hasLoaded) resource.abort()
    hasLoaded = true
    loading.value = true
    error.value = null
    // a reload may follow a change to the records; ask for the exact total again
    exactTotal.value = null
    const request = resource
      .fetch(getParams(), { onSuccess: onLoad, onError: onLoadError })
      // onLoadError already handles a failed load
      .catch(() => {})
    latestRequest = request
    request.then(() => request === latestRequest && (loading.value = false))
  }

  function onLoad(response) {
    answered = true
    stopCached?.()
    onResponse(response)
  }

  function onLoadError(loadError) {
    error.value = loadError
    // the page shows Not permitted itself
    if (loadError.exc_type === 'PermissionError') return
    toast.error(loadError.messages?.[0] || __('Could not load the list'))
  }

  /** The cached answer for these filters, drawn until this page's own answer. */
  function showCached() {
    const cached = resource.data
    if (answered || !cached || (viewName && !savedView.value)) return
    if (!seeded) setFilters(getSeedFilters())
    const cachedFilters = JSON.stringify(cached.view?.filters || {})
    if (cachedFilters !== JSON.stringify(filters.value)) return
    // the refresh asks for as many rows as are drawn
    const drawn = cached.records?.length || 0
    if (!isKanban && drawn > pageLength.value) {
      pageLength.value = drawn
    }
    scrollTopToRestore = scrollTops.get(JSON.stringify(listKey)) ?? null
    onResponse(cached)
  }

  /** Where the rows were scrolled to, for the next visit in this tab. */
  function saveScrollTop(scrollTop) {
    scrollTops.set(JSON.stringify(listKey), scrollTop)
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
        fields: [...getKanbanExtraFields(meta.value), ...fetchFields.value],
      }
    }
    return {
      ...common,
      page_length: pageLength.value,
      // the phone list shows no capped total; a loaded page past the cap keeps its count
      count_limit: isPhone.value ? 0 : Math.max(COUNT_LIMIT, pageLength.value),
      view_type: viewType,
      group_by_field: viewType === 'group_by' ? settings.groupByField : null,
      // a card shows the fields its cards.js names (fetchFields), not columns
      columns: viewType === 'cards' ? null : settings.columns,
      fields: [...getExtraFields(meta.value), ...fetchFields.value],
    }
  }

  function seed() {
    const state = getSavedViewState(savedView.value)
    setFilters(getSeedFilters())
    sort.value = state.orderBy ? getSort(state.orderBy) : []
    for (const key of SETTING_KEYS) settings[key] = state[key] ?? null
    baseline.value = null
    takeGroupBy()
  }

  // the list view's header menu opened this standard Group by view for a field:
  // it groups by it at once, and saves it once the view has loaded
  let groupByToSave = false
  function takeGroupBy() {
    if (viewType !== 'group_by' || viewName) return
    const fieldname = takeGroupByRequest(doctype)
    if (!fieldname) return
    settings.groupByField = fieldname
    groupByToSave = true
  }

  /** A standard view's URL filters, else the view's saved ones. */
  function getSeedFilters() {
    const saved = getSavedViewState(savedView.value).filters || {}
    if (viewName) return saved
    const query = getQueryFilters(route.query, pageQueryKeys)
    return Object.keys(query).length ? query : saved
  }

  function onResponse(response) {
    data.value = response
    // the defaults the server filled in are what it just answered
    if (fillFromResponse(getResponseState(response))) {
      loadedKey = requestKey.value
    }
    if (!baseline.value) {
      baseline.value = getViewKey()
      if (groupByToSave) {
        groupByToSave = false
        standardSave = standardSave.then(saveStandardView)
      }
    }
    if (isKanban) {
      const columns = settings.kanbanColumns || []
      kanban.value = { data: getKanbanData(response, columns) }
      return
    }
    listModel.data = { ...response, list_script: scripts.data?.list_script }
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

  /** The saved settings as one string. */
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
    return JSON.stringify([userFilters.value, getSettingsKey()])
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
      filters: userFilters.value,
      order_by: orderBy.value,
      group_by_field: settings.groupByField,
      column_field: settings.columnField,
      title_field: settings.titleField,
      kanban_fields: settings.cardFields || [],
      kanban_columns: getKanbanSettingsColumns(settings.kanbanColumns || []),
      group_by_settings: settings.groupBySettings,
      columns,
      rows: [...new Set(rows)],
      load_default_columns: false,
    }
  }

  // a standard view saves each change of its filters and settings at once, one
  // save after another, so two quick changes never create two standard views
  let standardSave = Promise.resolve()
  watch(getViewKey, () => {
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
    const { name, label, icon } = savedView.value
    await call('crm.fcrm.doctype.crm_view_settings.crm_view_settings.update', {
      view: { ...getViewPayload(), name, label, icon },
    })
    await reloadViews()
    baseline.value = getViewKey()
  }

  if (!viewName) {
    syncFiltersWithRoute({
      filters: userFilters,
      setFilters,
      route,
      router,
      pageQueryKeys,
    })
  }

  /** A clicked cell narrows the list to its value; a clicked value again clears it. */
  function filterBy(fieldname, value) {
    const dict = { ...userFilters.value }
    if (value == null || value === '' || isSameFilter(dict[fieldname], value)) {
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
    data,
    error,
    listModel,
    kanban,
    conditions,
    sort,
    settings,
    filters,
    userFilters,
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
    filterBy,
    setFilters,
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
