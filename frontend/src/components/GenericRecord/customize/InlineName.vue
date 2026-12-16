<!-- A tab's or quick action's name edited in place: the input sits on the label's own 20px line, with no border or padding of its own, so the text does not move; its host draws the 28px box with a 1px outline-gray-4 edge. It opens with the text selected. Enter or leaving it saves, Esc cancels, and an empty name is `placeholder`, the team's, again. -->
<template>
  <span
    ref="root"
    data-no-drag
    class="inline-name inline-flex min-w-0 cursor-text"
    :style="{ width }"
    @keydown.enter.prevent="finish(true)"
    @keydown.esc.stop.prevent="finish(false)"
    @focusout="onFocusOut"
    @click.stop
    @dblclick.stop
    @contextmenu.stop
  >
    <TextInput
      v-model="text"
      size="sm"
      variant="ghost"
      :placeholder="placeholder"
      :aria-label="__('Name')"
      class="w-full"
    />
  </span>
</template>

<script setup>
import { TextInput } from 'frappe-ui'
import { computed, nextTick, onMounted, ref, useTemplateRef } from 'vue'

const props = defineProps({
  /** The name as it is now. */
  label: { type: String, required: true },
  /** The name an empty input saves, the one beneath. */
  placeholder: { type: String, default: '' },
  /** Take the host's whole lane; else the width follows the text. */
  fill: { type: Boolean, default: false },
})

const emit = defineEmits(['save', 'cancel'])

const text = ref(props.label)
const root = useTemplateRef('root')
const width = computed(() =>
  props.fill ? '100%' : `${Math.min(Math.max(text.value.length, 4) + 1, 26)}ch`,
)
let isDone = false

onMounted(async () => {
  await nextTick()
  const input = root.value?.querySelector('input')
  input?.focus({ preventScroll: true })
  input?.select()
})

function onFocusOut(event) {
  if (root.value?.contains(event.relatedTarget)) return
  finish(true)
}

function finish(isKept) {
  if (isDone) return
  isDone = true
  if (isKept) emit('save', text.value.trim() || props.placeholder)
  else emit('cancel')
}
</script>

<style scoped>
/* the label's own line: no box, padding or ring of the input's; the host draws the edge */
.inline-name :deep(input) {
  @apply h-5 rounded-none border-0 bg-transparent p-0 text-base leading-5 text-inherit shadow-none outline-none ring-0;
}
.inline-name :deep(input)::selection {
  @apply bg-surface-blue-2 text-ink-gray-9;
}
</style>
