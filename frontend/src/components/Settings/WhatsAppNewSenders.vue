<template>
  <div
    class="flex items-center justify-between gap-4 max-sm:flex-col max-sm:items-stretch max-sm:gap-2"
  >
    <div class="flex min-w-0 flex-1 flex-col gap-1">
      <span class="text-base-medium text-ink-gray-8">
        {{ __('Create from a new number') }}
      </span>
      <span class="text-p-sm text-ink-gray-6">
        {{
          __(
            'Messages from numbers already in CRM always go to their lead or deal.',
          )
        }}
      </span>
    </div>
    <div class="w-full shrink-0 sm:w-40">
      <Select
        v-model="newSenders"
        class="w-full"
        :aria-label="__('Create from a new number')"
        :options="options"
      />
    </div>
  </div>
</template>

<script setup>
import Select from '@/components/Controls/Select.vue'
import { computed } from 'vue'

const props = defineProps({
  // the account page's useAccount() controller
  controller: { type: Object, required: true },
})

const options = [
  { label: __('Nothing'), value: 'none' },
  { label: __('Lead'), value: 'CRM Lead' },
  { label: __('Deal'), value: 'CRM Deal' },
]

const newSenders = computed({
  get: () => props.controller.doc.append_to || 'none',
  set: (choice) =>
    props.controller.setAppendTo(choice === 'none' ? null : choice),
})
</script>
