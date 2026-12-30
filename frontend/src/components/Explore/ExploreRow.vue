<template>
  <button
    class="group flex w-full items-start gap-3 border-b border-outline-gray-1 py-3 text-left last:border-b-0 focus-visible:outline-none"
    @click="$emit('open')"
  >
    <span
      v-if="$slots.prefix"
      class="grid size-5 shrink-0 place-items-center text-ink-gray-5"
      aria-hidden="true"
    >
      <slot name="prefix" />
    </span>
    <span class="min-w-0 flex-1">
      <span
        class="block text-base-medium text-ink-gray-8 transition-colors group-hover:text-ink-gray-9 group-focus-visible:underline group-focus-visible:underline-offset-4"
      >
        {{ title }}
      </span>
      <span v-if="description" class="mt-0.5 block text-p-sm text-ink-gray-5">
        {{ description }}
      </span>
    </span>
    <span
      class="flex min-h-5 shrink-0 items-center gap-1.5 text-sm tabular-nums text-ink-gray-5"
    >
      <slot name="suffix">
        <span class="lucide-chevron-right size-4 text-ink-gray-4" />
      </slot>
    </span>
  </button>
</template>

<script setup>
defineProps({
  title: { type: String, required: true },
  description: { type: String, default: '' },
})
defineEmits(['open'])
</script>
