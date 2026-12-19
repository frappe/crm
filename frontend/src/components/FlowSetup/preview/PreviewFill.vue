<template>
  <!-- a skeleton bar and the value share the cell, so a row fills in and back out -->
  <span class="relative flex min-w-0 items-center">
    <span
      aria-hidden="true"
      class="absolute start-0 h-2.5 rounded-full bg-surface-gray-2 transition-opacity duration-200 motion-reduce:transition-none"
      :class="[bar, !ghost && 'opacity-0']"
    />
    <span
      class="flex min-w-0 items-center transition-[opacity,transform] duration-200 ease-out motion-reduce:transition-none"
      :class="ghost && 'translate-x-6 opacity-0 rtl:-translate-x-6'"
    >
      <slot />
    </span>
  </span>
</template>

<script setup>
defineProps({
  /** True shows the bar: the value is not in yet. */
  ghost: { type: Boolean, default: false },
  /** The bar's width class. */
  bar: { type: String, default: 'w-24' },
})
</script>
