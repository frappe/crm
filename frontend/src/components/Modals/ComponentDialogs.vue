<!-- The dialogs and sheets showComponentDialog opened. -->
<template>
  <component
    :is="dialog.component"
    v-for="dialog in componentDialogs"
    :key="dialog.key"
    v-bind="getProps(dialog)"
  />
</template>

<script setup>
import {
  closeComponentDialog,
  componentDialogs,
} from '@/utils/componentDialogs'
import { mergeProps } from 'vue'

// a dialog's own update handler, such as a reload when it closes, runs too
function getProps(dialog) {
  return mergeProps(dialog.props, {
    [dialog.model]: dialog.open,
    [`onUpdate:${dialog.model}`]: (open) =>
      open || closeComponentDialog(dialog),
  })
}
</script>
