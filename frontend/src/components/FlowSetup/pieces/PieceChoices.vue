<template>
  <!-- one-line answers that act at once: each row's box lines up with the content's edge, as buttons do -->
  <div class="flex flex-col pt-4">
    <ItemListRow
      v-for="choice in choices"
      :key="choice.key"
      as="button"
      type="button"
      size="md"
      class="h-10 text-start enabled:hover:bg-surface-gray-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-outline-gray-3"
      :disabled="disabled"
      @click="emit('pick', choice)"
    >
      <template #prefix>
        <span
          class="size-4 text-ink-gray-5"
          :class="choice.icon"
          aria-hidden="true"
        />
      </template>
      <span class="block truncate">{{ choice.label }}</span>
    </ItemListRow>
  </div>
</template>

<script setup>
import { ItemListRow } from 'frappe-ui'

defineProps({
  // [{ key, icon, label }]
  choices: { type: Array, required: true },
  disabled: { type: Boolean, default: false },
})

const emit = defineEmits(['pick'])
</script>
