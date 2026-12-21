<template>
  <p
    v-if="message.kind === 'flow'"
    class="text-p-base text-ink-gray-8"
    :class="first ? 'mt-1' : 'mt-5'"
  >
    {{ message.text }}
  </p>
  <div v-else-if="message.kind === 'me'" class="mt-5 flex justify-end">
    <span
      class="max-w-[85%] rounded-6 bg-surface-gray-2 px-3 py-1.5 text-p-base text-ink-gray-8"
    >
      {{ message.text }}
    </span>
  </div>
  <FlowAnswer
    v-else-if="message.kind === 'answer'"
    class="mt-5"
    :text="message.text"
  />
  <div
    v-else
    class="flex min-h-8 items-center gap-2 text-base text-ink-gray-8"
    :class="first ? 'mt-1' : 'mt-4'"
  >
    <span
      class="lucide-check size-4 shrink-0 text-ink-green-5"
      aria-hidden="true"
    />
    <span class="min-w-0">{{ message.text }}</span>
    <!-- a sub-step's Change, or its Changing badge -->
    <slot name="end" />
  </div>
</template>

<script setup>
import FlowAnswer from '@/components/FlowChat/FlowAnswer.vue'

// kind: flow (CRM's fixed line), me (what the user typed or picked),
// answer (Flow's reply, Markdown) or ok (a saved result)
defineProps({
  message: { type: Object, required: true },
  first: { type: Boolean, default: false },
})
</script>
