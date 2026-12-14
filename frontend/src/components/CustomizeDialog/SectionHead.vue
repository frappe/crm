<!-- A section's title line as the real page draws it: in a form part FormLayoutSection's label (14px medium, a chevron when collapsible), in the side panel SidePanelSection's (14px semibold on a 42px line, chevron-up). The whole line is the drag handle: a click selects the section (its host does), a double-click renames it in place. The ⋯ at the right end shows on hover, on focus or while the section is selected, and hides while a column's ring shows. The host is `group/section` and draws the selection ring. -->
<template>
  <div
    :data-section-handle="isRenaming ? undefined : ''"
    class="flex items-center gap-1.5"
    :class="[
      look === 'panel' ? 'h-[42px]' : 'h-7',
      !isRenaming && 'cursor-grab active:cursor-grabbing',
    ]"
  >
    <span
      class="flex min-w-0 items-center leading-5"
      :class="[
        look === 'panel'
          ? 'text-base font-semibold text-ink-gray-8 [&_input]:!font-semibold'
          : 'text-base-medium text-ink-gray-9 [&_input]:!font-medium',
        isRenaming &&
          '-ml-1.5 h-7 rounded-4 border border-outline-gray-4 pl-[5px] pr-1.5',
      ]"
      @dblclick.stop="emit('rename')"
    >
      <InlineName
        v-if="isRenaming"
        :label="section.label"
        :placeholder="section.label || __('Untitled section')"
        @save="(label) => emit('renameSave', label)"
        @cancel="emit('renameCancel')"
      />
      <Tooltip v-else :text="__('Drag to move')" :hoverDelay="0.6">
        <span class="truncate" :class="!section.label && 'text-ink-gray-5'">
          {{ sectionLabel(section) }}
        </span>
      </Tooltip>
    </span>
    <span
      v-if="look === 'panel'"
      class="lucide-chevron-up size-4 shrink-0 text-ink-gray-5"
      aria-hidden="true"
    />
    <span
      v-else-if="section.collapsible"
      class="lucide-chevron-right size-4 shrink-0 rotate-90 text-ink-gray-9"
      aria-hidden="true"
    />
    <span v-if="section.collapsed" class="shrink-0 text-base text-ink-gray-5">
      {{ __('Starts collapsed') }}
    </span>
    <div
      data-no-drag
      class="-mr-1.5 ml-auto flex shrink-0 items-center opacity-0 group-focus-within/section:opacity-100 group-hover/section:opacity-100"
      :class="[
        (isSelected || isMenuOpen) && '!opacity-100',
        !isMenuOpen && HIDE_FOR_COLUMN,
      ]"
      @click.stop
    >
      <Dropdown v-model:open="isMenuOpen" :options="menu">
        <Button
          variant="ghost"
          size="sm"
          icon="lucide-ellipsis"
          :aria-label="__('{0} section menu', [sectionLabel(section)])"
        />
      </Dropdown>
    </div>
  </div>
</template>

<script setup>
import InlineName from '@/components/GenericRecord/customize/InlineName.vue'
import { Button, Dropdown, Tooltip } from 'frappe-ui'
import { ref } from 'vue'
import { sectionLabel } from './editorMenus'

defineProps({
  section: { type: Object, required: true },
  menu: { type: Array, required: true },
  isSelected: { type: Boolean, default: false },
  isRenaming: { type: Boolean, default: false },
  /** `form` (Details) or `panel` (Side panel). */
  look: { type: String, default: 'form' },
})
const emit = defineEmits(['rename', 'renameSave', 'renameCancel'])

const isMenuOpen = ref(false)
// a column's ring takes the line; the section's ⋯ would read as the column's
const HIDE_FOR_COLUMN =
  'group-has-[[data-column]:hover]/section:!opacity-0 group-has-[[data-column-ring]]/section:!opacity-0'
</script>
