<!-- The side panel's sections in Arrange page mode: each is one outlined card, one line high and never the section's body, so the list keeps its shape before, during and after a drag; gaps, not lines, part the cards. Drag the card to move the section (a grab cursor says so, unless a script sets the order). A card is the title on the page's section-title lane, then muted on the right a field section's count and "Starts collapsed" when set ("6 fields · Starts collapsed"), and ⋯, muted until the card is hovered (Move up, Move down, Starts collapsed, Edit fields… on a field section, Hide; a right-click opens it too). A section this record does not show is a dashed card with no fill that says when it shows. "+ Add section" ends the list. -->
<template>
  <div
    class="flex flex-col"
    :class="list.isLocked && '[&_[data-no-drag]]:opacity-40'"
    :inert="list.isLocked || undefined"
  >
    <Draggable
      :modelValue="list.placed"
      itemKey="name"
      :disabled="list.isOrderCode"
      class="flex flex-col gap-2 px-2 pt-2.5"
      v-bind="drag.options"
      @start="drag.onStart"
      @end="drag.onEnd"
      @update:modelValue="drag.onUpdate"
    >
      <template #item="{ element: item }">
        <!-- the title's 7px inset and the border put it on the 16px lane -->
        <div
          data-drag-handle
          class="customize-card group flex h-9 min-w-0 items-center gap-1.5 rounded-4 border pl-[7px] pr-0.5 transition-colors duration-500"
          :class="[
            list.isConditional(item.name)
              ? 'border-dashed border-outline-gray-3'
              : 'border-outline-gray-2 bg-surface-base hover:border-outline-gray-3',
            !list.isOrderCode && 'cursor-grab',
            // a section Flow just changed lights up on its card
            list.lit.includes(item.name) && '!bg-surface-blue-2',
          ]"
          :data-section="item.name"
          @contextmenu.prevent="menuFor = item.name"
        >
          <Tooltip
            :text="item.reason"
            :disabled="!list.isConditional(item.name)"
            placement="left"
          >
            <span
              class="min-w-0 flex-1 truncate text-base"
              :class="
                list.isConditional(item.name)
                  ? 'text-ink-gray-5'
                  : 'font-semibold text-ink-gray-8'
              "
            >
              {{ item.label }}
            </span>
          </Tooltip>
          <span
            v-if="getNote(item.name)"
            class="shrink-0 whitespace-nowrap text-base text-ink-gray-5"
          >
            {{ getNote(item.name) }}
          </span>
          <ItemMenu
            :list="list"
            :item="item"
            direction="column"
            :editFields="item.name in fieldCounts ? onEditFields : null"
            :open="menuFor === item.name"
            @update:open="(open) => (menuFor = open ? item.name : null)"
          />
        </div>
      </template>
    </Draggable>
    <div class="px-2 py-2">
      <HiddenItemsMenu
        :list="list"
        :label="__('Add section')"
        :emptyTooltip="__('No section is hidden')"
        align="start"
      />
    </div>
  </div>
</template>

<script setup>
import HiddenItemsMenu from '@/components/GenericRecord/customize/HiddenItemsMenu.vue'
import ItemMenu from '@/components/GenericRecord/customize/ItemMenu.vue'
import { useSortDrag } from '@/components/GenericRecord/customize/useSortDrag'
import { Tooltip } from 'frappe-ui'
import { ref } from 'vue'
import Draggable from 'vuedraggable'

const props = defineProps({
  /** The side panel sections, a LayoutList. */
  list: { type: Object, required: true },
  /** A field section's field count by its name, as the Side Panel layout has them now. */
  fieldCounts: { type: Object, default: () => ({}) },
})

const emit = defineEmits(['editFields'])

const drag = useSortDrag((names) => props.list.move(names))
const menuFor = ref(null)

function onEditFields(name) {
  emit('editFields', name)
}

// "6 fields · Starts collapsed"
function getNote(name) {
  const count = props.fieldCounts[name]
  return [
    count !== undefined &&
      (count === 1 ? __('1 field') : __('{0} fields', [count])),
    props.list.collapsed[name] && __('Starts collapsed'),
  ]
    .filter(Boolean)
    .join(' · ')
}
</script>
