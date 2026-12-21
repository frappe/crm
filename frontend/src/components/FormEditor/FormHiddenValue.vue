<template>
  <div class="flex min-h-8 items-center gap-2">
    <span
      class="lucide-eye-off size-4 shrink-0 text-ink-gray-5"
      aria-hidden="true"
    />
    <span class="min-w-0 flex-1 truncate text-base text-ink-gray-8">
      {{ field.label }}
    </span>
    <Select
      v-if="options"
      v-model="field.default"
      class="w-[120px] shrink-0"
      :size
      :options
      :placeholder="__('Pick one')"
      :error="error"
      :aria-label="field.label"
    />
    <TextInput
      v-else
      v-model="field.default"
      class="w-[120px] shrink-0"
      :size
      :error="error"
      :aria-label="field.label"
    />
  </div>
</template>

<script setup>
import { Select, TextInput, createResource } from 'frappe-ui'
import { computed } from 'vue'

/* A value every submission gets, for a field visitors never see; a Select or Link picks from its options. */
const props = defineProps({
  // { fieldname, label, fieldtype, options, default }
  field: { type: Object, required: true },
  size: { type: String, default: 'md' },
})

const LINK_OPTIONS_LIMIT = 500

const records =
  props.field.fieldtype === 'Link'
    ? createResource({
        url: 'frappe.client.get_list',
        params: {
          doctype: props.field.options,
          fields: ['name'],
          order_by: 'name asc',
          limit_page_length: LINK_OPTIONS_LIMIT,
        },
        cache: ['form-editor-link-options', props.field.options],
        auto: true,
      })
    : null

const options = computed(() => {
  if (!['Select', 'Link'].includes(props.field.fieldtype)) return null
  const names =
    props.field.fieldtype === 'Select'
      ? (props.field.options || '').split('\n').filter(Boolean)
      : (records.data ?? []).map((record) => record.name)
  // a saved value stays pickable while the list loads, or after its record went away
  if (props.field.default && !names.includes(props.field.default)) {
    names.unshift(props.field.default)
  }
  return names.map((name) => ({ label: name, value: name }))
})

const error = computed(() =>
  String(props.field.default ?? '').trim() ? '' : __('Needs a value'),
)
</script>
