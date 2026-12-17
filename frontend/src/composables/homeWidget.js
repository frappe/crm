import { usersStore } from '@/stores/users'
import { call, createResource, frappeRequest, toast } from 'frappe-ui'
import { computed, ref, watch } from 'vue'

export const homeVersion = ref(0)

export function refreshHome() {
  homeVersion.value++
}

// What Home last showed, for this session. A new Home, like the one setup opens or one
// visited again, starts on it and refreshes in the background instead of loading from empty.
const lastSeen = new Map()

export function remember(key, data) {
  lastSeen.set(JSON.stringify(key), data)
  return data
}

export function recall(key) {
  return lastSeen.get(JSON.stringify(key))
}

// A GET sends every param as text, so empty ones are left out instead of reading "undefined".
export function withoutEmpty(params) {
  return Object.fromEntries(
    Object.entries(params).filter(([, value]) => value != null && value !== ''),
  )
}

export function get(method, params = {}) {
  return frappeRequest({
    url: method,
    method: 'GET',
    params: withoutEmpty(params),
  })
}

export function useAskFlow() {
  const resource = createResource({
    url: 'crm.api.home.ui.get_ask_flow',
    method: 'GET',
    auto: true,
    initialData: recall(['ask-flow']),
    onSuccess: (data) => remember(['ask-flow'], data),
  })
  return resource
}

export function useHomeWidget(widget, config = () => ({})) {
  const params = () => ({
    widget,
    doctype: config().doctype,
    period: config().period,
    filters: config().filters,
  })
  const resource = createResource({
    url: 'crm.api.home.get_widget',
    makeParams: params,
    auto: true,
    initialData: recall(['widget', params()]),
    onSuccess: (data) => remember(['widget', resource.params], data),
  })
  watch(
    [
      homeVersion,
      () => config().doctype,
      () => config().period,
      () => JSON.stringify(config().filters || {}),
    ],
    () => resource.reload(),
  )
  return resource
}

export function useTabbedHomeWidget(widget, tab, config = () => ({})) {
  const params = () =>
    withoutEmpty({ widget, tab: tab.value, doctype: config().doctype })
  const resource = createResource({
    url: 'crm.api.home.get_tab',
    method: 'GET',
    makeParams: params,
    auto: true,
    initialData: recall(['tab', params()]),
    onSuccess: (data) => remember(['tab', resource.params], data),
  })
  watch([homeVersion, tab, () => config().doctype], () => resource.reload())
  return resource
}

// Briefs are kept per tab, so switching back shows the last one while it reloads.
// The tab starts empty: the first reply names the tab the user left Home on.
export function useBrief() {
  const { isManager } = usersStore()
  const kept = recall(['brief'])
  const tab = ref(kept?.tab ?? null)
  const briefs = ref({ ...kept?.briefs })
  const counts = ref({ ...kept?.counts })
  watch(
    [tab, briefs, counts],
    () =>
      remember(['brief'], {
        tab: tab.value,
        briefs: { ...briefs.value },
        counts: { ...counts.value },
      }),
    { deep: true },
  )
  const brief = computed(() => briefs.value[tab.value])
  // A refresh or a doctype change makes every reply asked for before it stale.
  let generation = 0

  function load(which = tab.value) {
    const asked = generation
    return get('crm.api.home.get_brief', { tab: which })
      .then((reply) => {
        if (asked !== generation) return
        briefs.value[reply.tab] = reply
        counts.value[reply.tab] = reply.total
        tab.value ??= reply.tab
      })
      .catch((error) =>
        toast.error(error.messages?.[0] || __('Could not load the brief')),
      )
  }

  function loadOtherCount() {
    if (!isManager()) return
    const other = tab.value === 'team' ? 'mine' : 'team'
    const asked = generation
    get('crm.api.home.ui.get_brief_count', { tab: other }).then((count) => {
      if (asked === generation) counts.value[other] = count
    })
  }

  function reloadAll() {
    generation++
    briefs.value = {}
    load()
    loadOtherCount()
  }

  function setTab(next) {
    tab.value = next
    load(next)
    call('crm.api.home.ui.set_brief_tab', { tab: next })
  }

  function setDoctype(doctype) {
    call('crm.api.home.ui.set_brief_doctype', { doctype }).then(reloadAll)
  }

  load().then(loadOtherCount)
  watch(homeVersion, reloadAll)

  return { tab, brief, counts, setTab, setDoctype }
}
