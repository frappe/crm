<template>
  <!-- one-line answers that act at once. Rows sit 8px inside the outline, so their 8px hover fill
       is concentric with its 16px corners; icons stay on the content's edge -->
  <div class="-mx-2 flex flex-col pt-2">
    <!-- a native button: `as="button"` would resolve to frappe-ui's Button, registered app-wide -->
    <button
      v-for="choice in choices"
      :key="choice.key"
      type="button"
      class="group rounded-4 text-start focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-outline-gray-3"
      :disabled="disabled"
      @click="emit('pick', choice)"
    >
      <ItemListRow
        size="sm"
        class="h-10"
        :class="!disabled && 'group-hover:bg-surface-gray-2'"
        :disabled="disabled"
      >
        <template #prefix>
          <LoadingIndicator
            v-if="loading === choice.key"
            class="size-4 text-ink-gray-5"
          />
          <span
            v-else
            class="size-4 text-ink-gray-5"
            :class="choice.icon"
            aria-hidden="true"
          />
        </template>
        <span class="block truncate">{{ choice.label }}</span>
      </ItemListRow>
    </button>
  </div>
</template>

<script setup>
import { ItemListRow, LoadingIndicator } from 'frappe-ui'

defineProps({
  // [{ key, icon, label }]
  choices: { type: Array, required: true },
  disabled: { type: Boolean, default: false },
  // the key of the choice whose save runs: a spinner takes its icon's place
  loading: { type: String, default: null },
})

const emit = defineEmits(['pick'])
</script>
