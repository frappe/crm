<template>
  <!-- "Add …" under a piece's rows: subtle, its box on the rows' lane -->
  <div class="pt-1">
    <Button
      variant="subtle"
      icon-left="lucide-plus"
      :label="label"
      :disabled="disabled"
      @click="emit('add')"
    />
  </div>
</template>

<script setup>
import { Button } from 'frappe-ui'

defineProps({
  label: { type: String, required: true },
  disabled: { type: Boolean, default: false },
})
const emit = defineEmits(['add'])
</script>
