<template>
  <!-- one line for a piece's state: loading, failed (with a subtle Try again) or empty -->
  <div
    class="flex min-h-10 items-center gap-3 text-base"
    :role="state === 'failed' ? 'alert' : 'status'"
  >
    <LoadingIndicator
      v-if="state === 'loading'"
      class="size-4 shrink-0 text-ink-gray-5"
    />
    <span
      v-else-if="state === 'failed'"
      class="lucide-circle-alert size-4 shrink-0 text-ink-red-4"
      aria-hidden="true"
    />
    <span
      class="min-w-0"
      :class="state === 'failed' ? 'text-ink-red-4' : 'text-ink-gray-5'"
    >
      {{ text }}
    </span>
    <Button
      v-if="state === 'failed' && onRetry"
      variant="subtle"
      :label="__('Try again')"
      @click="onRetry()"
    />
  </div>
</template>

<script setup>
import { Button, LoadingIndicator } from 'frappe-ui'

defineProps({
  // loading, failed or empty
  state: { type: String, required: true },
  text: { type: String, required: true },
  // a failed state with this shows Try again
  onRetry: { type: Function, default: null },
})
</script>
