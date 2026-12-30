<template>
  <div v-if="loading" class="px-[4.4rem] pt-10" role="status">
    <span class="sr-only">{{ __('Loading…') }}</span>
    <Skeleton class="h-4 w-32 rounded-1" />
    <Skeleton class="mt-2.5 h-3.5 w-64 rounded-1" />
    <Skeleton class="mt-6 h-72 w-full rounded-5" />
    <Skeleton v-for="i in 3" :key="i" class="mt-6 h-3.5 w-48 rounded-1" />
  </div>
  <div
    v-else
    class="flex h-full flex-col items-center justify-center gap-1 px-6 text-center"
    role="status"
  >
    <span class="lucide-cloud-off size-5 text-ink-gray-4" aria-hidden="true" />
    <p class="mt-1.5 text-base-medium text-ink-gray-8">
      {{ __('Can’t reach the docs') }}
    </p>
    <p class="text-p-sm text-ink-gray-6">
      {{ __('Your CRM server needs internet access to docs.frappe.io.') }}
    </p>
    <Button class="mt-3" :label="__('Try again')" @click="$emit('retry')" />
  </div>
</template>

<script setup>
import { Button, Skeleton } from 'frappe-ui'

defineProps({
  loading: { type: Boolean, required: true },
})
defineEmits(['retry'])
</script>
