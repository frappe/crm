<!-- One row of the Inbox thread for emails it does not show: an icon on the avatars' lane, what is hidden and, at the end, from when to when. -->
<template>
  <!-- the thread rows' height, surface and hover on a ghost Button -->
  <Button
    variant="ghost"
    class="!h-10 !justify-start !rounded-[10px] !text-ink-gray-6 hover:!bg-surface-gray-1 [&>span]:flex-1"
    :class="isPhone ? 'w-full !px-0' : '-mx-2 w-[calc(100%+1rem)] !px-2'"
    :disabled="loading"
  >
    <span class="flex w-full items-center gap-3 text-base">
      <span class="flex size-6 shrink-0 items-center justify-center">
        <LoadingIndicator v-if="loading" class="size-4" />
        <span
          v-else
          class="size-4 text-ink-gray-5"
          :class="icon"
          aria-hidden="true"
        />
      </span>
      <span class="min-w-0 truncate">{{ label }}</span>
      <span class="ml-auto shrink-0 text-xs text-ink-gray-5">{{ range }}</span>
    </span>
  </Button>
</template>

<script setup>
import { isPhone } from '@/composables/phone'
import { Button, LoadingIndicator } from 'frappe-ui'

defineProps({
  icon: { type: String, required: true },
  label: { type: String, required: true },
  /** "Thu – Yesterday". */
  range: { type: String, default: '' },
  loading: { type: Boolean, default: false },
})
</script>
