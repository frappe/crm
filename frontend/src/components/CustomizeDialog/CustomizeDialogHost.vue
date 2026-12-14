<!-- The app's one Customize dialog (customizeDialog.js); its code loads on the first open. -->
<template>
  <CustomizeDialog
    v-if="customizeRequest"
    :key="customizeOpenCount"
    :modelValue="true"
    v-bind="customizeRequest"
    @update:modelValue="(isOpen) => isOpen || closeCustomizeDialog()"
  />
</template>

<script setup>
import { defineAsyncComponent } from 'vue'
import {
  closeCustomizeDialog,
  customizeOpenCount,
  customizeRequest,
} from './customizeDialog'

const CustomizeDialog = defineAsyncComponent(
  () => import('./CustomizeDialog.vue'),
)
</script>
