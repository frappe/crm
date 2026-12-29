import {
  catalog,
  isRegistered,
  newItem,
  persistedLayout,
  withMinSize,
} from '@/components/Home/widgets'
import { usersStore } from '@/stores/users'
import { copy } from '@/utils'
import { rememberHome } from '@/utils/startup'
import { get, recall, remember } from '@/composables/homeWidget'
import { call, toast } from 'frappe-ui'
import { computed, ref } from 'vue'

function homeApi(target) {
  if (target === 'mine') {
    return {
      get: () => get('crm.api.home.ui.get_layout'),
      save: (layout) => call('crm.api.home.ui.save_layout', { layout }),
      reset: () => call('crm.api.home.ui.reset_layout'),
    }
  }
  const role = target
  return {
    get: () => get('crm.api.home.ui.get_default_layout', { role }),
    save: (layout) =>
      call('crm.api.home.ui.save_default_layout', { role, layout }),
    reset: () => call('crm.api.home.ui.reset_default_layout', { role }),
  }
}

export function useHomeLayout() {
  const { isManager } = usersStore()

  const target = ref('mine')
  const items = ref([])
  const saved = ref([])
  const loading = ref(false)
  const editing = ref(false)

  const endpoints = () => homeApi(target.value)

  const visibleItems = computed({
    get: () => items.value.filter((item) => isRegistered(item.name)),
    set: (visible) => {
      const hidden = items.value.filter((item) => !isRegistered(item.name))
      items.value = [...visible, ...hidden]
    },
  })

  const availableWidgets = computed(() =>
    catalog({
      manager:
        target.value === 'mine' ? isManager() : target.value === 'manager',
      items: items.value,
    }),
  )

  const dirty = computed(
    () => persistedLayout(items.value) !== persistedLayout(saved.value),
  )

  async function load(nextTarget = 'mine') {
    target.value = nextTarget
    const kept = recall(['layout', nextTarget])
    if (kept) apply(kept)
    loading.value = !kept
    try {
      apply(await endpoints().get())
    } finally {
      loading.value = false
    }
  }

  function apply(home) {
    remember(['layout', target.value], home)
    saved.value = home.layout.map((item) => withMinSize(item))
    items.value = copy(saved.value)
    if (target.value === 'mine')
      rememberHome(visibleItems.value.map((item) => item.layout))
  }

  async function edit(nextTarget = 'mine') {
    if (nextTarget !== target.value) await load(nextTarget)
    editing.value = true
  }

  async function finish() {
    editing.value = false
    if (target.value !== 'mine') await load('mine')
  }

  function cancel() {
    items.value = copy(saved.value)
    finish()
  }

  async function save() {
    await run(() => endpoints().save(items.value))
  }

  async function reset() {
    await run(() => endpoints().reset())
  }

  async function run(request) {
    try {
      apply(await request())
      await finish()
    } catch (error) {
      toast.error(error.messages?.[0] || __('Could not save Home layout'))
    }
  }

  function addWidget(widget) {
    items.value = [...items.value, newItem(widget, items.value)]
  }

  async function updateConfig(item, config) {
    item.config = config
    if (editing.value) return
    await save()
    items.value = copy(saved.value)
  }

  return {
    target,
    loading,
    editing,
    dirty,
    visibleItems,
    availableWidgets,
    load,
    edit,
    cancel,
    save,
    reset,
    addWidget,
    updateConfig,
  }
}
