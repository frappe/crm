<template>
  <!-- one line: icon, label, the part's line, then its badge and chevron or action -->
  <ItemListRow
    size="sm"
    class="h-10"
    :class="hover && 'group-hover:bg-surface-gray-2'"
  >
    <template #prefix>
      <slot name="icon">
        <span class="size-4 text-ink-gray-5" :class="icon" aria-hidden="true" />
      </slot>
    </template>
    <span class="flex min-w-0 items-center gap-3">
      <span class="w-32 shrink-0 truncate font-medium text-ink-gray-8">
        {{ label }}
      </span>
      <span class="min-w-0 truncate text-ink-gray-5">{{ line }}</span>
    </span>
    <template v-if="$slots.default" #suffix>
      <span class="flex items-center gap-2"><slot /></span>
    </template>
  </ItemListRow>
</template>

<script setup>
import { ItemListRow } from 'frappe-ui'

defineProps({
  icon: { type: String, default: '' },
  label: { type: String, required: true },
  line: { type: String, default: '' },
  // inside a native button: the row's fill on hover
  hover: { type: Boolean, default: false },
})
</script>
