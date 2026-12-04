<template>
  <div class="flex h-full flex-col items-center justify-center gap-4 px-6">
    <p class="text-base text-ink-gray-5">{{ title }}</p>
    <dl
      class="grid grid-cols-[auto_auto] items-center gap-x-3 gap-y-2 text-sm text-ink-gray-5"
    >
      <dt class="flex justify-end gap-1">
        <KeyboardShortcut bg>
          <span class="lucide-arrow-up size-3" aria-hidden="true" />
          <span class="sr-only">{{ __('Up arrow') }}</span>
        </KeyboardShortcut>
        <KeyboardShortcut bg>
          <span class="lucide-arrow-down size-3" aria-hidden="true" />
          <span class="sr-only">{{ __('Down arrow') }}</span>
        </KeyboardShortcut>
      </dt>
      <dd>{{ __('Move through the list') }}</dd>
      <dt class="flex justify-end">
        <KeyboardShortcut bg meta>
          <span class="lucide-corner-down-left size-3" aria-hidden="true" />
          <span class="sr-only">{{ __('Enter') }}</span>
        </KeyboardShortcut>
      </dt>
      <dd>{{ __('Open the full page') }}</dd>
    </dl>
  </div>
</template>

<script setup>
import KeyboardShortcut from '@/components/KeyboardShortcut.vue'

defineProps({
  // such as "Select a lead to open it here"
  title: { type: String, required: true },
})
</script>
