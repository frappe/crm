<!-- One people row of the side panel: a label named by an icon, then whatever shows or edits the people. -->
<template>
  <div class="grid grid-cols-[120px_minmax(0,1fr)] items-center gap-2">
    <span class="flex min-w-0 items-center gap-2 text-base text-ink-gray-5">
      <slot name="icon">
        <span class="size-4 shrink-0" :class="icon" aria-hidden="true" />
      </slot>
      <span class="truncate">{{ label }}</span>
    </span>
    <slot />
  </div>
</template>

<script setup>
defineProps({
  label: { type: String, required: true },
  /** A lucide class, `lucide-user`; the `icon` slot draws any other icon. */
  icon: { type: String, default: '' },
})
</script>
