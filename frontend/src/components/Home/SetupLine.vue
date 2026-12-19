<template>
  <div v-if="left" class="flex min-h-9 items-center gap-2">
    <FlowIcon class="size-4 shrink-0 text-ink-gray-5" aria-hidden="true" />
    <span class="text-base text-ink-gray-7">{{ label }}</span>
    <Button
      variant="solid"
      :label="__('Continue')"
      @click="router.push({ name: 'Setup' })"
    />
  </div>
</template>

<script setup>
import FlowIcon from '@/components/Icons/FlowIcon.vue'
import { Button } from 'frappe-ui'
import { useRouter } from 'vue-router'

// The first admin's Flow setup steps left (boot `flow_setup_left`; the setup chat
// keeps it current). Continue opens the setup chat: the next step, or Ready's list.
const router = useRouter()
const left = (window.flow_setup_left ?? []).length
const label =
  left === 1 ? __('Setup: 1 thing left') : __('Setup: {0} things left', [left])
</script>
