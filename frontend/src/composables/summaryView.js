import {
  getStatusDotProps,
  useRecordStatus,
} from '@/composables/useRecordStatus'
import {
  getDoctypeLabel,
  getDoctypeNoun,
  getDoctypeRoute,
  hasGenericListPage,
} from '@/utils/doctypeRoutes'
import { getLinkTitle } from '@/utils/genericList'
import { getListStatusTheme, getStatusMeta } from '@/utils/statusTheme'
import {
  getAddValueMenu,
  getGroupMenu,
  getValueMenu,
} from '@/utils/summaryMenus'
import {
  getGroupField,
  getGroupLabel as getGroupFieldLabel,
  getOrderLabel,
  getOrderOptions,
  getGroupChipTitle,
  getGroupFilters,
  getGroupQuery,
  getNextOrder,
  withChangedValue,
  withColumnWidth,
  withGroupBy,
  withoutValue,
  withValue,
} from '@/utils/summaryView'
import { frappeRequest, toast } from 'frappe-ui'
import { computed, ref, shallowRef, watch } from 'vue'

/**
 * A summary view's groups and setup on top of the generic list's view: the
 * view loads the first page and keeps the setup in `settings.summary`; Show
 * more adds the next pages here, and each change of the setup loads again.
 */
export function useSummaryView(view, meta) {
  const { doctype, settings } = view
  const fields = computed(() => meta.value?.fields || [])
  // the groups past the first page, for the answer they follow
  const more = shallowRef({ after: null, groups: [] })
  const loadingMore = ref(false)
  const statusDots = useStatusDots(meta)

  const response = computed(() => view.data.value)
  const setup = computed(() => settings.summary)
  const groups = computed(() => {
    const first = response.value?.groups || []
    const extra = more.value.after === response.value ? more.value.groups : []
    return [...first, ...extra]
  })
  const hasMore = computed(
    () => !!response.value && groups.value.length < response.value.group_count,
  )
  const groupField = computed(() => response.value?.group_field || null)
  const plural = getDoctypeLabel(doctype).toLocaleLowerCase()
  const noun = getDoctypeNoun(doctype).toLocaleLowerCase()

  watch(response, () => (loadingMore.value = false))

  const orderContext = computed(() => ({
    groupField: getGroupField(
      fields.value,
      setup.value?.group_by?.[0]?.fieldname,
    ),
    values: response.value?.values || [],
    plural,
  }))
  const orderLabel = computed(() =>
    getOrderLabel(setup.value?.order, orderContext.value),
  )
  const orderOptions = computed(() =>
    getOrderOptions(setup.value?.order, orderContext.value).map((option) => ({
      ...option,
      onClick: () => change({ ...setup.value, order: option.value }),
    })),
  )

  // skeleton rows until the answer for this setup and these filters is in
  const loading = computed(() => !response.value || view.loading.value)
  const isFiltered = computed(() => !!view.conditions.value.length)
  const isEmpty = computed(() => !loading.value && !response.value.total.count)
  const emptyTitle = computed(() =>
    isFiltered.value
      ? __('No {0} match these filters', [plural])
      : __('No {0} yet', [plural]),
  )
  const emptyDescription = computed(() =>
    isFiltered.value
      ? __('Remove a filter or clear them all to see the summary again.')
      : '',
  )
  // converted Currency values say which currency they are in
  const convertedNote = computed(() => {
    const converted = response.value?.values?.find((v) => v.is_converted)
    if (!converted) return ''
    const field = fields.value.find((f) => f.fieldname === converted.fieldname)
    return __("{0} is converted to {1} at each {2}'s exchange rate.", [
      __(field?.label || converted.fieldname),
      converted.currency,
      noun,
    ])
  })

  async function showMore() {
    const after = response.value
    loadingMore.value = true
    try {
      const page = await frappeRequest({
        url: 'crm.api.list_view.get_summary_view',
        method: 'QUERY',
        params: { ...view.getParams(), start: groups.value.length },
      })
      if (after !== response.value) return
      const shown = more.value.after === after ? more.value.groups : []
      more.value = { after, groups: [...shown, ...page.groups] }
    } catch (error) {
      toast.error(error.messages?.[0] || __('Could not load more groups'))
    } finally {
      if (after === response.value) loadingMore.value = false
    }
  }

  function change(newSetup) {
    settings.summary = newSetup
  }

  /** The route to the list of a group's records: the summary's filters and the group's. */
  function getGroupRoute(group) {
    const field = groupField.value
    const filters = getGroupFilters(view.filters.value, field, group)
    const others = Object.keys(filters).length - 1
    const title = getGroupChipTitle(
      getGroupFieldLabel(field, field.date_unit),
      getGroupLabel(group),
      others,
    )
    const route = getDoctypeRoute(doctype, null, { viewType: 'list' })
    const query = getGroupQuery(filters, hasGenericListPage(doctype), title)
    return { ...route, query }
  }

  /** A group's label: a Link's title, else what the server named it. */
  function getGroupLabel(group) {
    const field = groupField.value
    if (group.is_not_set || field?.fieldtype !== 'Link') return group.label
    return getLinkTitle(field.options, group.value, response.value?.link_titles)
  }

  const menus = {
    addValue: computed(() =>
      getAddValueMenu(fields.value, setup.value, (value) =>
        change(withValue(setup.value, value)),
      ),
    ),
    groupBy: computed(() =>
      getGroupMenu(
        fields.value,
        setup.value?.group_by?.[0],
        (fieldname, unit) => change(withGroupBy(setup.value, fieldname, unit)),
      ),
    ),
    /** The menu of the value at `index`. */
    value: (index) =>
      getValueMenu(fields.value, setup.value.values[index], {
        change: (value) => change(withChangedValue(setup.value, index, value)),
        remove: () => change(withoutValue(setup.value, index)),
      }),
  }
  const groupLabel = computed(() => {
    const group = setup.value?.group_by?.[0] || {}
    return getGroupFieldLabel(
      getGroupField(fields.value, group.fieldname),
      group.date_unit,
    )
  })

  /** What the palette offers: the "+" menu, the grouping's menu and the orders. */
  function getPaletteSummary() {
    if (!setup.value) return null
    return {
      addValue: menus.addValue.value,
      groupBy: menus.groupBy.value,
      groupLabel: groupLabel.value,
      orders: orderOptions.value,
      orderLabel: orderLabel.value,
    }
  }

  return {
    doctype,
    fields,
    menus,
    getPaletteSummary,
    groupLabel,
    response,
    setup,
    groups,
    hasMore,
    loadingMore,
    groupField,
    plural,
    noun,
    statusDots,
    orderLabel,
    orderOptions,
    loading,
    isFiltered,
    isEmpty,
    emptyTitle,
    emptyDescription,
    convertedNote,
    showMore,
    getGroupRoute,
    getGroupLabel,
    getRecordsLabel: (count) => `${count} ${count === 1 ? noun : plural}`,
    /** A dragged width, saved with the setup as the list saves its columns'; none resets it. */
    setColumnWidth: (key, width) =>
      change(withColumnWidth(setup.value, key, width)),
    sortBy: (column) =>
      change({
        ...setup.value,
        order: getNextOrder(setup.value.order, column),
      }),
  }
}

/** Each status's dot, as IndicatorIcon props, when the summary groups by the status field. */
function useStatusDots(meta) {
  const status = useRecordStatus(meta, ref([]))
  return computed(() => {
    const dots = {}
    for (const option of status.options.value) {
      const color =
        option.color ||
        getListStatusTheme(getStatusMeta(meta.value), 'status', option.value)
      dots[option.value] = getStatusDotProps(color)
    }
    return dots
  })
}
