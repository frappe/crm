import {
  getCalculationRequest,
  setCalculation as withCalculation,
} from '@/utils/listCalculations'
import { useDebounceFn } from '@vueuse/core'
import { call, toast } from 'frappe-ui'
import { computed, shallowRef, watch } from 'vue'

const DEBOUNCE_MS = 300

/**
 * The footer calculations of a generic list view: the saved `{fieldname: key}`
 * in the view's settings, and their values over every record the list's
 * filters match, from crm.api.list_view.get_list_calculations.
 *
 * The footer shows while the list edits, and on any list view with
 * calculations on its shown columns (`canShow()` says the view type and the
 * screen allow a footer at all). Values are asked for only while it shows:
 * again when the filters, the columns or the calculations change, on every
 * list load (a bulk edit, a delete, a refresh) and on `reload()` after a cell
 * save, debounced.
 */
export function useListCalculations({
  doctype,
  view,
  meta,
  canShow,
  isEditing,
}) {
  const values = shallowRef({})

  const calculations = computed(() => view.settings.calculations || {})
  const request = computed(() =>
    getCalculationRequest(
      calculations.value,
      (view.settings.columns || []).map((column) => column.key),
      meta.value,
    ),
  )
  const hasAny = computed(() => Object.keys(request.value).length > 0)
  const isShown = computed(() => canShow() && (isEditing() || hasAny.value))

  let latest = 0
  async function load() {
    const turn = ++latest
    const asked = request.value
    if (!isShown.value || !hasAny.value) {
      values.value = {}
      return
    }
    try {
      const result = await call('crm.api.list_view.get_list_calculations', {
        doctype,
        calculations: asked,
        filters: view.filters.value,
      })
      if (turn === latest) values.value = result || {}
    } catch (error) {
      if (turn !== latest || !isShown.value) return
      values.value = {}
      toast.error(error.messages?.[0] || __('Could not calculate the totals'))
    }
  }

  const reload = useDebounceFn(load, DEBOUNCE_MS)
  watch(
    () => [
      JSON.stringify([request.value, view.filters.value]),
      isShown.value,
      view.loadCount.value,
    ],
    reload,
    { immediate: true },
  )

  /** Saves a column's calculation with the view, as a column change is saved; `null` drops it. */
  function set(fieldname, key) {
    view.settings.calculations = withCalculation(
      view.settings.calculations,
      fieldname,
      key,
    )
  }

  return { calculations, values, hasAny, isShown, reload, set }
}
