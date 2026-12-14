<!-- A section's title row in the Customize dialog: selectable, with a grip to drag it and a ⋯ menu; a right-click opens the same menu. -->
<template>
  <div
    class="group/head flex h-9 cursor-pointer items-center gap-2 rounded-4 border px-2"
    :class="
      isSelected
        ? 'border-outline-gray-5'
        : 'border-transparent hover:border-outline-gray-3'
    "
    @click.stop="emit('select')"
    @contextmenu="emit('context', $event)"
  >
    <span
      data-section-handle
      class="lucide-grip-vertical size-4 shrink-0 cursor-grab text-ink-gray-4"
      aria-hidden="true"
    />
    <span
      class="flex-1 truncate text-lg-semibold"
      :class="section.label ? 'text-ink-gray-9' : 'text-ink-gray-5'"
    >
      {{ sectionLabel(section) }}
    </span>
    <span v-if="section.collapsed" class="shrink-0 text-base text-ink-gray-5">
      {{ __('Starts collapsed') }}
    </span>
    <span data-no-drag @click.stop>
      <Dropdown :options="menu">
        <Button
          variant="ghost"
          icon="lucide-ellipsis"
          :aria-label="__('{0} section menu', [sectionLabel(section)])"
        />
      </Dropdown>
    </span>
  </div>
</template>

<script setup>
import { Button, Dropdown } from 'frappe-ui'
import { sectionLabel } from './editorMenus'

defineProps({
  section: { type: Object, required: true },
  menu: { type: Array, required: true },
  isSelected: { type: Boolean, default: false },
})
const emit = defineEmits(['select', 'context'])
</script>
