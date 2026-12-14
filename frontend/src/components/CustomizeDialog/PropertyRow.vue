<!-- One line of the right panel: a label on its lane, then the control. -->
<template>
  <div class="flex gap-2" :class="top ? 'items-start' : 'h-10 items-center'">
    <span
      class="w-28 shrink-0 text-base text-ink-gray-6"
      :class="top && 'flex h-10 items-center'"
    >
      {{ label }}
    </span>
    <div class="flex min-w-0 flex-1 items-center">
      <slot />
    </div>
  </div>
</template>

<script setup>
defineProps({
  label: { type: String, required: true },
  /** The control is taller than a line, such as a list: the label sits on its first line. */
  top: { type: Boolean, default: false },
})
</script>
