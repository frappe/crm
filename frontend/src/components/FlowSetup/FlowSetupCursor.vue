<template>
  <div
    aria-hidden="true"
    class="pointer-events-none absolute left-0 top-0 z-30 transition-[transform,opacity] duration-500 ease-in-out motion-reduce:hidden"
    :class="!shown && 'opacity-0'"
    :style="{ transform: `translate(${x}px, ${y}px)` }"
  >
    <div
      class="relative size-5 origin-top-left drop-shadow transition-transform duration-[120ms] ease-out"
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
      class="absolute left-3.5 top-4 flex items-center gap-1.5 whitespace-nowrap rounded-full bg-surface-gray-10 px-2.5 py-1 text-base font-medium text-ink-base shadow"
    >
      <FlowIcon class="size-4 shrink-0" />{{ label }}
    </div>
  </div>
</template>

<script setup>
import FlowIcon from '@/components/Icons/FlowIcon.vue'

/* Flow at work in the welcome window: a pointer gliding to a spot (physical px from the top left) with a pill saying what it does there. `pressed` is the click. */
defineProps({
  x: { type: Number, default: 0 },
  y: { type: Number, default: 0 },
  label: { type: String, default: '' },
  shown: { type: Boolean, default: true },
  pressed: { type: Boolean, default: false },
})
</script>
