<!-- The tab bar in Customize page mode: each shown tab drags by its handle and hides from the eye-off on hover; "+ Add tab" shows a hidden tab again. The tabs wrap, so every one can be dragged. -->
<template>
  <div
    class="flex min-h-[45px] shrink-0 items-start gap-2 border-b px-3 py-1.5"
  >
    <Draggable
      :modelValue="barItems"
      itemKey="name"
      :disabled="list.isOrderCode"
      class="flex min-w-0 flex-1 flex-wrap items-center gap-1"
      v-bind="drag.options"
      @start="drag.onStart"
      @end="drag.onEnd"
      @update:modelValue="drag.onUpdate"
    >
      <template #item="{ element: tab }">
        <div
          class="group flex h-8 shrink-0 select-none items-center gap-1.5 rounded-md pl-1.5 pr-2.5 text-base text-ink-gray-7 hover:bg-surface-gray-2"
          :class="list.isOrderCode && 'pl-2.5'"
        >
          <span
            v-if="!list.isOrderCode"
            data-drag-handle
            class="lucide-grip-vertical size-4 shrink-0 cursor-grab text-ink-gray-4"
            :aria-label="__('Drag {0}', [tab.label])"
          />
          <span class="whitespace-nowrap">{{ tab.label }}</span>
          <Button
            v-if="list.canHide(tab.name)"
            variant="ghost"
            size="sm"
            icon="lucide-eye-off"
            class="-mr-1.5 opacity-0 focus-visible:opacity-100 group-hover:opacity-100"
            :aria-label="__('Hide {0}', [tab.label])"
            :tooltip="__('Hide {0}', [tab.label])"
            @click="list.hide(tab.name)"
          />
        </div>
      </template>
    </Draggable>
    <HiddenItemsMenu
      :label="__('Add tab')"
      :hiddenCount="list.hiddenItems.length"
      :groups="menuGroups"
      :emptyTooltip="__('No tab is hidden')"
    />
  </div>
</template>

<script setup>
import HiddenItemsMenu from '@/components/GenericRecord/customize/HiddenItemsMenu.vue'
import { useSortDrag } from '@/components/GenericRecord/customize/useSortDrag'
import { Button } from 'frappe-ui'
import { computed } from 'vue'
import Draggable from 'vuedraggable'

const props = defineProps({
  /** The tabs, a LayoutList. */
  list: { type: Object, required: true },
})

// the bar holds the tabs the page shows; the others wait in the menu
const barItems = computed(() => props.list.placed.filter((tab) => tab.isShown))
const drag = useSortDrag((names) => props.list.move(names))

const menuGroups = computed(() => [
  {
    title: __('Hidden tabs'),
    items: props.list.hiddenItems.map((tab) => ({
      ...tab,
      note: tab.reason,
      actionLabel: props.list.canHide(tab.name) ? __('Show') : '',
      onAction: () => props.list.show(tab.name),
    })),
  },
  {
    title: __('Shown only sometimes'),
    items: props.list.placed
      .filter((tab) => !tab.isShown)
      .map((tab) => ({
        ...tab,
        note: tab.reason,
        actionLabel: props.list.canHide(tab.name) ? __('Hide') : '',
        onAction: () => props.list.hide(tab.name),
      })),
  },
])
</script>
