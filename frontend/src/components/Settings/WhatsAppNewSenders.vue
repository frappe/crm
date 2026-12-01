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
import { useAppendToggle } from '@whatsapp/ui'
import { computed } from 'vue'

const props = defineProps({
  // the account page's useAccount() controller
  controller: { type: Object, required: true },
})

const createsLeads = useAppendToggle(props.controller, {
  append_to: 'CRM Lead',
  trigger_on: 'Incoming',
})
const createsDeals = useAppendToggle(props.controller, {
  append_to: 'CRM Deal',
  trigger_on: 'Incoming',
})

const options = [
  { label: __('Nothing'), value: 'none' },
  { label: __('Lead'), value: 'lead' },
  { label: __('Deal'), value: 'deal' },
]

// the two rows are exclusive (crm.api.whatsapp.validate_account), so one choice sets both
const newSenders = computed({
  get: () =>
    createsDeals.value ? 'deal' : createsLeads.value ? 'lead' : 'none',
  set: (choice) => {
    createsLeads.value = choice === 'lead'
    createsDeals.value = choice === 'deal'
  },
})
</script>
