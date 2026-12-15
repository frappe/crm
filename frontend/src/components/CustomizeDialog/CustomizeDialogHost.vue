<!-- The app's one Customize dialog (customizeDialog.js); its code loads on the first open. An addressed dialog whose hash went (Back) asks to discard its changes; Keep editing puts the hash back. One over a record dialog (`afterClose`) has no address: Back closes it the same way and the page stays. -->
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
import {
  computed,
  defineAsyncComponent,
  onBeforeUnmount,
  useTemplateRef,
  watch,
} from 'vue'
import { useRoute, useRouter } from 'vue-router'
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
const router = useRouter()

// the request less what only the host reads
const dialogProps = computed(() => {
  const { hasAddress, afterClose, ...props } = customizeRequest.value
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

// the record dialog under it keeps its address, so Back closes this instead
const removeGuard = router.beforeEach(() => {
  if (!customizeRequest.value?.afterClose) return true
  if (dialog.value) dialog.value.leave(() => {})
  else closeAddressedDialog()
  return false
})
onBeforeUnmount(removeGuard)
</script>
