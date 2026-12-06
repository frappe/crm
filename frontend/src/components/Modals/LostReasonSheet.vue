<!-- A phone's Lost reason: LostReasonModal's reason and notes in a bottom sheet. Cancel or a swipe down emits cancel. -->
<template>
  <BottomSheet v-model:open="open" :title="__('Why was it lost?')">
    <div class="flex flex-col gap-4 px-4 pb-8">
      <div class="flex flex-col gap-1.5">
        <span class="text-sm text-ink-gray-5">
          {{ __('Lost reason') }}
          <span class="text-ink-red-4">*</span>
        </span>
        <Link
          v-model="lostReason"
          doctype="CRM Lost Reason"
          :sheetTitle="__('Lost reason')"
        />
      </div>
      <div class="flex flex-col gap-1.5">
        <span class="text-sm text-ink-gray-5">
          {{ __('Lost notes') }}
          <span v-if="lostReason === 'Other'" class="text-ink-red-4">*</span>
        </span>
        <Textarea v-model="lostNotes" size="lg" :rows="3" />
      </div>
      <ErrorMessage :message="error" />
      <div class="flex flex-col gap-2">
        <Button size="lg" variant="solid" :label="__('Save')" @click="save" />
        <Button size="lg" :label="__('Cancel')" @click="open = false" />
      </div>
    </div>
  </BottomSheet>
</template>

<script setup>
import Link from '@/components/Controls/Link.vue'
import { providePhonePickers, useBackClose } from '@/composables/phone'
import { getLostReasonError } from '@/utils/lostReason'
import { BottomSheet, Button, ErrorMessage, Textarea } from 'frappe-ui'
import { ref, watch } from 'vue'

const emit = defineEmits(['save', 'cancel'])

const open = defineModel({ type: Boolean })

providePhonePickers()
useBackClose(
  () => open.value,
  () => (open.value = false),
)

const lostReason = ref('')
const lostNotes = ref('')
const error = ref('')
let isSaved = false

// any close but Save is a cancel
watch(open, (isOpen) => {
  if (!isOpen && !isSaved) emit('cancel')
})

function save() {
  error.value = getLostReasonError(lostReason.value, lostNotes.value)
  if (error.value) return
  isSaved = true
  emit('save', { lost_reason: lostReason.value, lost_notes: lostNotes.value })
  open.value = false
}
</script>
