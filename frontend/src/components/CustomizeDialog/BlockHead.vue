<!-- A built-in block's line in the Inbox Panel part (SidePanelEditor): its icon, its name and a quiet Built-in badge on one line. The whole line is the drag handle, as a section's title line is; ⋯ at the right end shows on hover, on focus or while the block is selected. A hidden block draws muted, with an eye-off mark. A block takes no field and has no name to edit. The host is `group/section` and draws the selection ring. -->
<template>
  <div
    data-section-handle
    class="flex h-7 cursor-grab items-center gap-2 active:cursor-grabbing"
  >
    <Tooltip :text="__('Built-in block: move it or hide it')" :hoverDelay="0.6">
      <span
        class="flex min-w-0 items-center gap-2"
        :class="section.hidden && 'opacity-60'"
      >
        <span
          class="size-4 shrink-0 text-ink-gray-6"
          :class="BLOCK_ICONS[section.name]"
          aria-hidden="true"
        />
        <span class="truncate text-base font-semibold text-ink-gray-8">
          {{ sectionLabel(section) }}
        </span>
        <span
          v-if="section.hidden"
          role="img"
          class="lucide-eye-off size-4 shrink-0 text-ink-gray-5"
          :aria-label="__('Hidden')"
        />
      </span>
    </Tooltip>
    <Badge :label="__('Built-in')" theme="gray" />
    <div
      data-no-drag
      class="-mr-1.5 ml-auto flex shrink-0 items-center opacity-0 group-focus-within/section:opacity-100 group-hover/section:opacity-100"
      :class="(isSelected || isMenuOpen) && '!opacity-100'"
      @click.stop
    >
      <Dropdown v-model:open="isMenuOpen" align="end" :options="menu">
        <Button
          variant="ghost"
          size="sm"
          icon="lucide-ellipsis"
          :aria-label="__('{0} block menu', [sectionLabel(section)])"
        />
      </Dropdown>
    </div>
  </div>
</template>

<script setup>
import { Badge, Button, Dropdown, Tooltip } from 'frappe-ui'
import { ref } from 'vue'
import { BLOCK_ICONS, sectionLabel } from './editorMenus'

defineProps({
  /** `{ name, label, block: true, hidden }`. */
  section: { type: Object, required: true },
  menu: { type: Array, required: true },
  isSelected: { type: Boolean, default: false },
})

const isMenuOpen = ref(false)
</script>
