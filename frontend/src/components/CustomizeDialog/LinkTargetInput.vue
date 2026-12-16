<!-- The record type a new Link field points to, or with `tables` the child table a Table field holds, typed in place. CRM's own come first, by the name people know ("Organization"); the DocType name shows only when two labels clash. -->
<template>
  <Combobox
    v-model="target"
    v-model:query="query"
    class="w-full"
    size="md"
    openOnFocus
    :options="options"
    :loading="loading && !targets.length"
    :placeholder="placeholder || __('Type a record type')"
    :emptyText="tables ? __('No table matches') : __('No record type matches')"
    :disabled="disabled"
  />
</template>

<script setup>
import { useDebounceFn } from '@vueuse/core'
import { Combobox } from 'frappe-ui'
import { computed, h, ref, watch } from 'vue'
import { getChildTables, getLinkTargets } from './layoutStore'

const props = defineProps({
  /** Child tables instead of record types: `all`, or `withLinkField` for a Table MultiSelect. */
  tables: { type: String, default: '' },
  placeholder: { type: String, default: '' },
  disabled: { type: Boolean, default: false },
})
const target = defineModel({ type: String, default: '' })
const query = ref('')
const targets = ref([])
const loading = ref(false)

const load = useDebounceFn(async () => {
  loading.value = true
  try {
    const get = props.tables
      ? (text) => getChildTables(text, props.tables === 'withLinkField')
      : getLinkTargets
    targets.value = (await get(query.value)).targets
  } finally {
    loading.value = false
  }
}, 200)
watch(query, load, { immediate: true })

const options = computed(() => {
  const counts = {}
  for (const { label } of targets.value)
    counts[label] = (counts[label] || 0) + 1
  const option = ({ name, label }) => ({
    label: __(label),
    value: name,
    slots:
      counts[label] > 1
        ? {
            suffix: () =>
              h('span', { class: 'text-base text-ink-gray-5' }, name),
          }
        : undefined,
  })
  return [
    {
      group: __('CRM'),
      options: targets.value.filter((t) => t.is_crm).map(option),
    },
    {
      group: __('Other'),
      options: targets.value.filter((t) => !t.is_crm).map(option),
    },
  ].filter((group) => group.options.length)
})
</script>
