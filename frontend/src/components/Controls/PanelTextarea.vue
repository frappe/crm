<template>
  <textarea
    v-if="editing"
    ref="area"
    data-slot="control"
    class="block w-full border-0 bg-transparent text-ink-gray-8 focus:ring-0"
    :value="modelValue"
    :placeholder="placeholder"
    @input="grow"
    @change="$emit('change', $event.target.value)"
    @blur="editing = false"
    @keydown.escape="$event.target.blur()"
  />
  <div
    v-else
    class="min-h-7 px-2 py-1 text-base leading-5"
    :class="[
      modelValue
        ? 'line-clamp-6 whitespace-pre-wrap break-words text-ink-gray-8'
        : 'truncate text-ink-gray-4',
      disabled ? '' : 'cursor-pointer',
    ]"
    :tabindex="disabled ? undefined : 0"
    @click="open"
    @focus="open"
  >
    {{ modelValue || placeholder }}
  </div>
</template>

<script setup>
import { nextTick, ref } from 'vue'

/** A side panel's multi-line text: six lines at rest, a textarea that grows while editing. */
const props = defineProps({
  modelValue: { type: String, default: '' },
  placeholder: { type: String, default: '' },
  disabled: { type: Boolean, default: false },
})

defineEmits(['change'])

const editing = ref(false)
const area = ref(null)

async function open() {
  if (props.disabled) return
  editing.value = true
  await nextTick()
  grow()
  area.value?.focus()
}

function grow() {
  const el = area.value
  if (!el) return
  el.style.height = 'auto'
  el.style.height = `${el.scrollHeight}px`
}
</script>
