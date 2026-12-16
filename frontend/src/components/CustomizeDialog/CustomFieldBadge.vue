<!-- What kind of field this is, when it is not the doctype's own: "Custom" in gray for a saved custom field, "Not saved" in amber for one made in this dialog. Nothing for the doctype's own fields. -->
<template>
  <Badge
    v-if="field.is_new"
    :label="__('Not saved')"
    theme="amber"
    variant="subtle"
    :size
  />
  <Badge
    v-else-if="field.is_custom_field"
    :label="__('Custom')"
    theme="gray"
    variant="subtle"
    :size
  />
</template>

<script setup>
import { Badge } from 'frappe-ui'

defineProps({
  /** `{ is_custom_field, is_new }`, as the layout editor keeps a field. */
  field: { type: Object, required: true },
  size: { type: String, default: 'md' },
})
</script>
