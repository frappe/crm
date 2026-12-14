<!-- Picks a saved view this layer can add, grouped by the list it belongs to. -->
<template>
  <Combobox
    :model-value="modelValue"
    :options="groups"
    :label="label"
    :placeholder="__('Search saved views')"
    :error="error || undefined"
    @update:model-value="(value) => emit('update:modelValue', value)"
  >
    <template #prefix>
      <span
        class="lucide-list-filter size-4 text-ink-gray-6"
        aria-hidden="true"
      />
    </template>
  </Combobox>
</template>

<script setup>
import { sessionStore } from '@/stores/session'
import { viewsStore } from '@/stores/views'
import { BUILT_IN_DOCTYPES, viewIcon } from '@/utils/navigation'
import { viewRoute } from '@/utils/landingPage'
import { addableViews } from './rows'
import { editor } from './editor'
import { Combobox } from 'frappe-ui'
import { computed } from 'vue'

defineProps({
  modelValue: { type: String, default: null },
  label: { type: String, default: '' },
  error: { type: String, default: null },
})
const emit = defineEmits(['update:modelValue'])

const { views } = viewsStore()
const session = sessionStore()

const groups = computed(() => {
  const byList = {}
  for (const view of addableViews(views.data, editor.layer, session.user)) {
    if (!viewRoute(view)) continue
    const list = __(BUILT_IN_DOCTYPES[view.dt] || view.dt)
    ;(byList[list] ||= []).push({
      label: __(view.label),
      value: String(view.name),
      icon: viewIcon(view),
      description: view.public ? __('Public') : __('Only you'),
    })
  }
  return Object.entries(byList)
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([group, options]) => ({ group, options }))
})
</script>
