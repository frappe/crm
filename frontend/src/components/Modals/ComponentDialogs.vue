<!-- The dialogs and sheets showComponentDialog opened. -->
<template>
  <component
    :is="dialog.component"
    v-for="dialog in componentDialogs"
    :key="dialog.key"
    v-bind="dialog.props"
    :modelValue="dialog.open"
    @update:modelValue="(open) => !open && closeComponentDialog(dialog)"
  />
</template>

<script setup>
import {
  closeComponentDialog,
  componentDialogs,
} from '@/utils/componentDialogs'
</script>
