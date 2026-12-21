<template>
  <!-- the label's own line in its own type, so nothing moves; the host draws the box -->
  <input
    ref="input"
    v-model="text"
    class="block w-full min-w-0 border-0 bg-transparent p-0 text-inherit placeholder:text-ink-gray-4 focus:outline-none focus:ring-0"
    style="font: inherit; line-height: inherit"
    :placeholder="placeholder"
    :aria-label="ariaLabel"
    @keydown.stop="onKeydown"
    @blur="finish(true)"
    @click.stop
    @dblclick.stop
    @contextmenu.stop
  />
</template>

<script setup>
import { nextTick, onMounted, ref, useTemplateRef } from 'vue'

/*
 * A section's or field's label edited in place on the card. It opens with the
 * text selected; Enter or leaving it saves, Esc cancels. An empty label saves
 * `fallback` (a field keeps its label; a section may be untitled).
 */
const props = defineProps({
  label: { type: String, required: true },
  fallback: { type: String, default: '' },
  placeholder: { type: String, default: '' },
  ariaLabel: { type: String, required: true },
})
const emit = defineEmits(['save', 'cancel'])

const text = ref(props.label)
const input = useTemplateRef('input')
let isDone = false

onMounted(async () => {
  await nextTick()
  input.value?.focus({ preventScroll: true })
  input.value?.select()
})

function onKeydown(event) {
  if (event.key === 'Enter') {
    event.preventDefault()
    finish(true)
  } else if (event.key === 'Escape') {
    event.preventDefault()
    finish(false)
  }
}

function finish(isKept) {
  if (isDone) return
  isDone = true
  if (isKept) emit('save', text.value.trim() || props.fallback)
  else emit('cancel')
}
</script>
