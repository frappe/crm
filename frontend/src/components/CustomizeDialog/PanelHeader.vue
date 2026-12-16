<!-- The right panel's head while something is selected: back to Fields to add, the item's name and kind, what the default slot adds (such as a field's Custom badge), the `actions` slot's buttons, and its ⋯ menu. -->
<template>
  <div class="flex h-12 items-center gap-2">
    <Button
      variant="ghost"
      icon="lucide-arrow-left"
      class="-ml-2 -mr-1 shrink-0"
      :tooltip="__('Back to fields (Esc)')"
      :aria-label="__('Back to fields')"
      @click="emit('back')"
    />
    <span class="min-w-0 truncate text-lg-semibold text-ink-gray-9">
      {{ title }}
    </span>
    <span class="shrink-0 truncate text-base text-ink-gray-5">{{ kind }}</span>
    <slot />
    <span class="flex-1" />
    <slot name="actions" />
    <Dropdown v-if="menu?.length" align="end" :options="menu">
      <Button
        variant="ghost"
        icon="lucide-ellipsis"
        :aria-label="__('{0} menu', [title])"
      />
    </Dropdown>
  </div>
</template>

<script setup>
import { Button, Dropdown } from 'frappe-ui'

defineProps({
  title: { type: String, default: '' },
  kind: { type: String, default: '' },
  menu: { type: Array, default: null },
})
const emit = defineEmits(['back'])
</script>
