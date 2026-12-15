<!-- The app's one Customize dialog (customizeDialog.js); its code loads on the first open. An addressed dialog whose hash went (Back) asks to discard its changes; Keep editing puts the hash back. -->
<template>
  <CustomizeDialog
    v-if="customizeRequest"
    ref="dialog"
    :key="customizeOpenCount"
    :modelValue="true"
    v-bind="dialogProps"
    @update:modelValue="(isOpen) => isOpen || closeAddressedDialog()"
    @part="showCustomizePart"
  />
</template>

<script setup>
import { computed, defineAsyncComponent, useTemplateRef, watch } from 'vue'
import { useRoute } from 'vue-router'
import {
  closeAddressedDialog,
  isCustomizeAddressed,
  showCustomizePart,
} from './customizeAddress'
import { customizeOpenCount, customizeRequest } from './customizeDialog'

const CustomizeDialog = defineAsyncComponent(
  () => import('./CustomizeDialog.vue'),
)
const dialog = useTemplateRef('dialog')
const route = useRoute()

// the request less what only the host reads
const dialogProps = computed(() => {
  const { hasAddress, ...props } = customizeRequest.value
  return props
})

watch(
  () => [isCustomizeAddressed.value, route.path],
  ([isAddressed, path], [, previousPath]) => {
    const request = customizeRequest.value
    if (isAddressed || !request?.hasAddress) return
    dialog.value?.leave((partKey) => {
      if (path === previousPath) return showCustomizePart(partKey)
      // the page it was opened on is gone: it stays, with no address
      request.hasAddress = false
    })
  },
)
</script>
