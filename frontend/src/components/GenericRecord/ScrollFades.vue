<!-- The fades at the ends of a row that scrolls sideways, over the part out of view; `hidden` is useScrollEnds's. Its parent is `relative` around the row. -->
<template>
  <div
    v-if="hidden.start"
    class="pointer-events-none absolute inset-y-0 left-0 w-8 bg-gradient-to-l from-transparent to-surface-base"
    aria-hidden="true"
  />
  <div
    v-if="hidden.end"
    class="pointer-events-none absolute inset-y-0 right-0 w-8 bg-gradient-to-r from-transparent to-surface-base"
    aria-hidden="true"
  />
</template>

<script setup>
defineProps({
  /** `{ start, end }`: which ends are out of view. */
  hidden: { type: Object, required: true },
})
</script>
