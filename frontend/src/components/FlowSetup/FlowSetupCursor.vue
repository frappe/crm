<template>
  <div
    aria-hidden="true"
    class="pointer-events-none absolute left-0 top-0 z-30 transition-[transform,opacity] duration-500 ease-in-out motion-reduce:transition-opacity"
    :class="!shown && 'opacity-0'"
    :style="{ transform: `translate(${x}px, ${y}px)` }"
  >
    <div
      class="relative size-5 origin-top-left drop-shadow transition-transform duration-[120ms] ease-out motion-reduce:hidden"
      :class="pressed && 'scale-75'"
    >
      <div
        class="absolute inset-0 bg-surface-base [clip-path:polygon(5%_0%,95%_42%,60%_58%,42%_95%)]"
      />
      <div
        class="absolute inset-0 bg-surface-gray-10 [clip-path:polygon(17%_13%,78%_42%,51%_50%,41%_76%)]"
      />
    </div>
    <div
      v-if="label"
      class="absolute top-4 flex items-center gap-1.5 whitespace-nowrap rounded-full bg-surface-gray-10 px-2.5 py-1 text-base font-medium text-ink-base shadow motion-reduce:top-0"
      :class="flip ? 'right-2' : 'left-3.5'"
    >
      <FlowIcon class="size-4 shrink-0" />{{ label }}
    </div>
  </div>
</template>

<script setup>
import FlowIcon from '@/components/Icons/FlowIcon.vue'

/*
 * Flow at work: a pointer gliding to a spot (physical px from the top left) with a pill saying what it does there. `pressed` is the click; `flip` puts the pill left of the pointer, near the right edge.
 * Reduced motion keeps the pill only, at the spot (the welcome story shows no cursor then).
 */
defineProps({
  x: { type: Number, default: 0 },
  y: { type: Number, default: 0 },
  label: { type: String, default: '' },
  shown: { type: Boolean, default: true },
  pressed: { type: Boolean, default: false },
  flip: { type: Boolean, default: false },
})
</script>
