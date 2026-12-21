<!-- The Details scene's open field: the field kit's Link control, held open on the draft's rows. With no doctype it never searches the site. The listener keeps `open` controlled, so a click or Escape outside does not close it. -->
<template>
  <Link
    :open="true"
    @update:open="() => {}"
    doctype=""
    :modelValue="modelValue"
    :extraOptions="options"
    :label="field.label"
    :placeholder="field.placeholder"
  />
</template>

<script setup>
import { Link } from '@framework/ui/components/Link'

defineProps({
  /** The kit's field node (FormLayoutField). */
  field: { type: Object, required: true },
  modelValue: { type: String, default: null },
  /** The draft's rows: `{ label, value }`. */
  options: { type: Array, required: true },
})
</script>
