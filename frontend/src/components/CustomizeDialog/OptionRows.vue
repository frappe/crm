<!-- A Select field's options as rows: Enter goes to the next row, a paste of several lines makes a row each, × removes a row (on hover), and the last row is always the empty one to add with. A blank option is never a row: "Starts empty" stands for it. -->
<template>
  <div ref="list" class="flex min-w-0 flex-1 flex-col">
    <div
      v-for="(option, index) in shownRows"
      :key="index"
      class="group/option flex h-10 items-center"
      @keydown.enter.prevent="next(index)"
      @keydown.delete="removeEmpty(index, $event)"
      @paste="paste(index, $event)"
    >
      <TextInput
        :modelValue="option"
        size="md"
        class="w-full"
        :disabled="disabled"
        :placeholder="index === options.length ? __('Add option') : ''"
        @update:modelValue="(text) => set(index, text)"
      >
        <template #prefix>
          <span
            class="size-4"
            :class="
              index === options.length ? 'lucide-plus text-ink-gray-5' : ''
            "
            aria-hidden="true"
          />
        </template>
        <template v-if="index < options.length && !disabled" #suffix>
          <Button
            variant="ghost"
            size="sm"
            icon="lucide-x"
            class="invisible -mr-1.5 group-hover/option:visible group-focus-within/option:visible"
            :aria-label="__('Remove {0}', [option])"
            @click="remove(index)"
          />
        </template>
      </TextInput>
    </div>
  </div>
</template>

<script setup>
import { Button, TextInput } from 'frappe-ui'
import { computed, nextTick, ref } from 'vue'

const props = defineProps({
  /** Shown, not changed: no row to add with. */
  disabled: { type: Boolean, default: false },
})
const options = defineModel({ type: Array, default: () => [] })
const list = ref(null)
const rows = computed(() => [...options.value, ''])
const shownRows = computed(() => (props.disabled ? options.value : rows.value))

function focus(index) {
  nextTick(() => list.value?.querySelectorAll('input')[index]?.focus())
}

// an emptied row goes when focus leaves it, so no blank option is kept
function set(index, text) {
  const next = [...options.value]
  next[index] = text
  options.value = next
}

function remove(index) {
  options.value = options.value.filter((_, position) => position !== index)
}

function next(index) {
  if (rows.value[index].trim()) focus(index + 1)
}

function removeEmpty(index, event) {
  if (rows.value[index] || index === 0 || index === options.value.length) return
  event.preventDefault()
  remove(index)
  focus(index - 1)
}

function paste(index, event) {
  const lines = (event.clipboardData?.getData('text') ?? '')
    .split('\n')
    .map((line) => line.trim())
    .filter(Boolean)
  if (lines.length < 2) return
  event.preventDefault()
  const next = [...options.value]
  next.splice(index, rows.value[index] ? 0 : 1, ...lines)
  options.value = next
  focus(index + lines.length)
}
</script>
