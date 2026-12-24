<!-- The full record page's Overview tab: where the record script's body shows
     while the tab is open. RecordPage keeps the body mounted on every tab (so
     the header it sets stays) and moves it here (provide RECORD_BODY_TARGET). -->
<template>
  <div
    ref="outlet"
    class="flex flex-col"
    :class="isPhone ? 'px-4 py-4' : 'py-6'"
  />
</template>

<script>
export const RECORD_BODY_TARGET = Symbol('recordBodyTarget')
</script>

<script setup>
import { isPhone } from '@/composables/phone'
import { inject, onBeforeUnmount, onMounted, useTemplateRef } from 'vue'

// a tab component gets the record's props, which the outlet does not need
defineOptions({ inheritAttrs: false })

const target = inject(RECORD_BODY_TARGET)
const outlet = useTemplateRef('outlet')

onMounted(() => (target.value = outlet.value))
onBeforeUnmount(() => {
  if (target.value === outlet.value) target.value = null
})
</script>
