<template>
  <div
    class="mt-2 flex items-center justify-between gap-4 py-3 max-sm:flex-col max-sm:items-stretch max-sm:gap-2"
  >
    <div class="flex flex-col">
      <div class="text-base text-ink-gray-8 sm:truncate">
        {{ __('New replies') }}
      </div>
      <div class="text-p-sm text-ink-gray-5">
        {{ __('Create a lead or deal from a reply by a number not in CRM') }}
      </div>
    </div>
    <div>
      <Select
        v-model="newSenders"
        :sheet-title="__('New replies')"
        :options="options"
        class="!w-36 max-sm:!w-full"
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
  { label: __('Do nothing'), value: 'none' },
  { label: __('Create a lead'), value: 'CRM Lead' },
  { label: __('Create a deal'), value: 'CRM Deal' },
]

const newSenders = computed({
  get: () => props.controller.doc.append_to || 'none',
  set: (choice) =>
    props.controller.setAppendTo(choice === 'none' ? null : choice),
})
</script>
