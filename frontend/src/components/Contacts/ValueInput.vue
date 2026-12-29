<!-- An inline input for a contact card's edit and add, with no buttons, as the side panel's fields: Enter or leaving it submits a changed value, Escape cancels without closing the card. -->
<template>
  <div class="flex flex-col gap-1 py-0.5">
    <TextInput
      ref="input"
      v-model="value"
      size="sm"
      :aria-label="label"
      :aria-describedby="hintId"
      :placeholder="placeholder"
      @keydown.enter.prevent="submit"
      @keydown.esc.stop.prevent="cancel"
      @blur="leave"
    >
      <template v-if="loading" #suffix>
        <LoadingIndicator class="size-3.5 text-ink-gray-5" />
      </template>
    </TextInput>
    <p :id="hintId" class="text-xs text-ink-gray-4">
      {{ __('Enter to save · Esc to cancel') }}
    </p>
  </div>
</template>

<script setup>
import { LoadingIndicator, TextInput } from 'frappe-ui'
import { onMounted, useId, useTemplateRef } from 'vue'

defineProps({
  label: { type: String, required: true },
  placeholder: { type: String, default: '' },
  loading: { type: Boolean, default: false },
})

const emit = defineEmits(['submit', 'cancel'])

const value = defineModel({ type: String, default: '' })

const input = useTemplateRef('input')
const hintId = useId()
const initial = value.value
// Escape removes the input, and a removed input may still blur
let cancelled = false
// a value Enter sent is not sent again when the input then blurs
let sent = null

onMounted(() => input.value?.focus())

function submit() {
  sent = value.value
  emit('submit')
}

function cancel() {
  cancelled = true
  emit('cancel')
}

// leaving keeps a changed value and drops an untouched or emptied one
function leave() {
  if (cancelled || value.value === sent) return
  const changed = value.value.trim() && value.value.trim() !== initial.trim()
  if (changed) submit()
  else cancel()
}
</script>
