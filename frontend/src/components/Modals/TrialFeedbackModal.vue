<template>
  <Dialog v-model:open="show" :title="__('What would help you decide?')">
    <template #default>
      <p class="-mt-3 mb-5 text-p-base text-ink-gray-6">
        {{ __('Pick anything that applies before your trial ends.') }}
      </p>
      <div class="flex flex-col gap-4">
        <div
          class="flex flex-col divide-y divide-outline-gray-1 rounded-5 border border-outline-gray-2"
        >
          <label
            v-for="reason in REASONS"
            :key="reason"
            class="flex cursor-pointer items-center gap-2.5 px-3 py-2 text-sm text-ink-gray-7 hover:text-ink-gray-9"
          >
            <Checkbox
              :model-value="picked.includes(reason)"
              @update:model-value="toggle(reason)"
            />
            {{ __(reason) }}
          </label>
        </div>
        <Textarea
          v-model="note"
          :rows="3"
          :placeholder="__('Anything else? (optional)')"
        />
        <Checkbox
          v-model="contact"
          :label="__('Have someone from Frappe contact us about plans')"
        />
      </div>
    </template>
    <template #actions>
      <div class="flex justify-end">
        <Button
          variant="solid"
          :label="__('Send feedback')"
          :disabled="!canSend"
          @click="send"
        />
      </div>
    </template>
  </Dialog>
</template>

<script setup>
import { useTelemetry } from '@framework/ui/telemetry'
import { Button, Checkbox, Dialog, Textarea, toast } from 'frappe-ui'
import { computed, ref } from 'vue'

const REASONS = [
  'A feature I need is missing',
  'Setting it up is taking too long',
  'I need to import my existing data',
  'Pricing is not clear',
  'I am still exploring',
]

const show = defineModel({ type: Boolean })
const { capture } = useTelemetry()

const picked = ref([])
const note = ref('')
const contact = ref(false)

const canSend = computed(
  () => picked.value.length || note.value.trim() || contact.value,
)

function toggle(reason) {
  picked.value = picked.value.includes(reason)
    ? picked.value.filter((r) => r !== reason)
    : [...picked.value, reason]
}

function send() {
  capture('trial_feedback', {
    reasons: picked.value,
    note: note.value.trim(),
    contact_requested: contact.value,
  })
  toast.success(
    contact.value
      ? __('Thanks, our team will contact you about plans')
      : __('Thanks for the feedback'),
  )
  picked.value = []
  note.value = ''
  contact.value = false
  show.value = false
}
</script>
