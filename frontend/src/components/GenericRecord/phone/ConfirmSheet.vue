<!-- A confirm on a phone: what will happen, the action and Cancel, in a bottom sheet. -->
<template>
  <BottomSheet v-model:open="open" :title="title">
    <div class="flex flex-col gap-5 px-4 pb-8">
      <p v-if="message" class="text-center text-p-base text-ink-gray-6">
        {{ message }}
      </p>
      <div class="flex flex-col gap-2">
        <Button
          size="lg"
          variant="solid"
          :theme="theme"
          :label="confirmLabel"
          :loading="loading"
          @click="emit('confirm')"
        />
        <Button size="lg" :label="__('Cancel')" @click="open = false" />
      </div>
    </div>
  </BottomSheet>
</template>

<script setup>
import { useBackClose } from '@/composables/phone'
import { BottomSheet, Button } from 'frappe-ui'

defineProps({
  title: { type: String, default: '' },
  message: { type: String, default: '' },
  confirmLabel: { type: String, required: true },
  theme: { type: String, default: 'gray' },
  loading: { type: Boolean, default: false },
})

const emit = defineEmits(['confirm'])

const open = defineModel('open', { type: Boolean, default: false })

useBackClose(
  () => open.value,
  () => (open.value = false),
)
</script>
