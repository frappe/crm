<!-- An inline input with a submit and a Cancel button, for a contact card's edit and add. Enter submits; Escape cancels without closing the card. -->
<template>
  <div class="flex items-center gap-1.5 py-0.5">
    <TextInput
      ref="input"
      v-model="value"
      class="min-w-0 flex-1"
      size="sm"
      :aria-label="label"
      :placeholder="placeholder"
      @keydown.enter.prevent="emit('submit')"
      @keydown.esc.stop.prevent="emit('cancel')"
    />
    <Button
      variant="solid"
      :label="submitLabel"
      :loading="loading"
      @click="emit('submit')"
    />
    <Button :label="__('Cancel')" @click="emit('cancel')" />
  </div>
</template>

<script setup>
import { Button, TextInput } from 'frappe-ui'
import { onMounted, useTemplateRef } from 'vue'

defineProps({
  label: { type: String, required: true },
  placeholder: { type: String, default: '' },
  submitLabel: { type: String, required: true },
  loading: { type: Boolean, default: false },
})

const emit = defineEmits(['submit', 'cancel'])

const value = defineModel({ type: String, default: '' })

const input = useTemplateRef('input')
onMounted(() => input.value?.focus())
</script>
