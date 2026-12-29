<template>
  <div class="border-t border-outline-gray-1 px-2 pb-1 pt-3">
    <p class="text-sm-medium text-ink-gray-8">
      {{ __('CRM {0} is available', [available]) }}
    </p>
    <p class="mt-1 text-p-xs text-ink-gray-5">
      {{
        __('You’re on {0}. Some features here may need an update.', [current])
      }}
    </p>
  </div>
</template>

<script setup>
defineProps({
  current: { type: String, required: true },
  available: { type: String, required: true },
})
</script>
