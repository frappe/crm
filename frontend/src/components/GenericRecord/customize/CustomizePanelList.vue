<!-- The side panel's sections in Customize page mode, one row each: drag by the handle, hide from the eye-off on hover, "+ Add section" shows a hidden one again. A section that shows only sometimes says when. -->
<template>
  <div class="flex flex-col">
    <Draggable
      :modelValue="list.placed"
      itemKey="name"
      :disabled="list.isOrderCode"
      v-bind="drag.options"
      @start="drag.onStart"
      @end="drag.onEnd"
      @update:modelValue="drag.onUpdate"
    >
      <template #item="{ element: section }">
        <div
          class="group flex h-12 select-none items-center gap-2.5 border-b px-4 hover:bg-surface-gray-1"
        >
          <span
            v-if="!list.isOrderCode"
            data-drag-handle
            class="lucide-grip-vertical size-4 shrink-0 cursor-grab text-ink-gray-4"
            :aria-label="__('Drag {0}', [section.label])"
          />
          <span
            class="min-w-0 flex-1 truncate text-base font-semibold text-ink-gray-8"
          >
            {{ section.label }}
          </span>
          <span
            v-if="section.reason"
            class="shrink-0 truncate text-base text-ink-gray-5"
          >
            {{ section.reason }}
          </span>
          <Button
            v-if="list.canHide(section.name)"
            variant="ghost"
            size="sm"
            icon="lucide-eye-off"
            class="-mr-1.5 opacity-0 focus-visible:opacity-100 group-hover:opacity-100"
            :aria-label="__('Hide {0}', [section.label])"
            :tooltip="__('Hide {0}', [section.label])"
            @click="list.hide(section.name)"
          />
        </div>
      </template>
    </Draggable>
    <div class="px-2 py-3">
      <HiddenItemsMenu
        :label="__('Add section')"
        :hiddenCount="list.hiddenItems.length"
        :groups="menuGroups"
        :emptyTooltip="__('No section is hidden')"
      />
    </div>
  </div>
</template>

<script setup>
import HiddenItemsMenu from '@/components/GenericRecord/customize/HiddenItemsMenu.vue'
import { getHiddenNote } from '@/components/GenericRecord/customize/pageItems'
import { useSortDrag } from '@/components/GenericRecord/customize/useSortDrag'
import { Button } from 'frappe-ui'
import { computed } from 'vue'
import Draggable from 'vuedraggable'

const props = defineProps({
  /** The side panel sections, a LayoutList. */
  list: { type: Object, required: true },
})

const drag = useSortDrag((names) => props.list.move(names))

const menuGroups = computed(() => [
  {
    title: __('Hidden sections'),
    items: props.list.hiddenItems.map((section) => ({
      ...section,
      note: getHiddenNote('panelSections', section.name),
      actionLabel: props.list.canHide(section.name) ? __('Show') : '',
      onAction: () => props.list.show(section.name),
    })),
  },
])
</script>
