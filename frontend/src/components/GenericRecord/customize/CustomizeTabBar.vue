<!-- The tab bar in Arrange page mode, one line as the page's own: each tab is an outlined card with its label and ⋮ (muted until the card is hovered). Drag the chip to move the tab (a grab cursor says so, unless a script sets the order); ⋮ or a right-click opens its menu (Move left, Move right, Hide); a click on the label does nothing, since the mode shows no tab's content. A tab this record does not show is a dashed card with no fill and says when it shows. "+ Add tab" sits outside the part that scrolls. -->
<template>
  <div
    class="flex shrink-0 items-center gap-1 border-b pr-5"
    :class="list.isLocked && '[&_[data-no-drag]]:opacity-40'"
    :inert="list.isLocked || undefined"
  >
    <div class="relative min-w-0 flex-1">
      <!-- each chip is its item's root: Draggable marks the root it drags -->
      <Draggable
        ref="row"
        :modelValue="list.placed"
        itemKey="name"
        :disabled="list.isOrderCode"
        class="flex h-[45px] items-center gap-1.5 overflow-x-auto px-3 [scrollbar-width:none] [&::-webkit-scrollbar]:h-0"
        v-bind="drag.options"
        @start="drag.onStart"
        @end="drag.onEnd"
        @update:modelValue="drag.onUpdate"
        @scroll.passive="measure"
      >
        <template #item="{ element: tab }">
          <div
            data-drag-handle
            class="customize-card group flex h-7.5 shrink-0 select-none items-center gap-0.5 rounded-4 border pl-2 pr-0.5 text-base transition-colors duration-500"
            :class="[
              list.isConditional(tab.name)
                ? 'border-dashed border-outline-gray-3 text-ink-gray-5'
                : 'border-outline-gray-2 bg-surface-base text-ink-gray-7 hover:border-outline-gray-3',
              !list.isOrderCode && 'cursor-grab',
              // a tab Flow just changed lights up on its own shape
              list.lit.includes(tab.name) && '!bg-surface-blue-2',
            ]"
            :data-tab="tab.name"
            @contextmenu.prevent="menuFor = tab.name"
          >
            <Tooltip
              :text="tab.reason"
              :disabled="!list.isConditional(tab.name)"
            >
              <span class="whitespace-nowrap">{{ tab.label }}</span>
            </Tooltip>
            <ItemMenu
              :list="list"
              :item="tab"
              icon="lucide-ellipsis-vertical"
              size="xs"
              :open="menuFor === tab.name"
              @update:open="(open) => (menuFor = open ? tab.name : null)"
            />
          </div>
        </template>
      </Draggable>
      <ScrollFades :hidden="hidden" />
    </div>
    <Button
      v-if="hidden.start || hidden.end"
      variant="ghost"
      :icon="hidden.end ? 'lucide-chevron-right' : 'lucide-chevron-left'"
      :label="hidden.end ? __('More tabs') : __('Earlier tabs')"
      @click="scrollOn"
    />
    <span class="mx-1.5 h-4 w-px bg-outline-gray-2" aria-hidden="true" />
    <HiddenItemsMenu
      :list="list"
      :label="__('Add tab')"
      :emptyTooltip="__('No tab is hidden')"
    />
  </div>
</template>

<script setup>
import ScrollFades from '@/components/GenericRecord/ScrollFades.vue'
import HiddenItemsMenu from '@/components/GenericRecord/customize/HiddenItemsMenu.vue'
import ItemMenu from '@/components/GenericRecord/customize/ItemMenu.vue'
import { useSortDrag } from '@/components/GenericRecord/customize/useSortDrag'
import { useScrollEnds } from '@/composables/scrollEnds'
import { Button, Tooltip } from 'frappe-ui'
import { computed, nextTick, ref, useTemplateRef, watch } from 'vue'
import Draggable from 'vuedraggable'

const props = defineProps({
  /** The tabs, a LayoutList. */
  list: { type: Object, required: true },
})

const drag = useSortDrag((names) => props.list.move(names))
const menuFor = ref(null)

const row = useTemplateRef('row')
const rowElement = computed(() => row.value?.$el)
const { hidden, measure, scrollOn } = useScrollEnds(rowElement)
watch(
  () => props.list.placed.map((tab) => tab.name).join(),
  () => nextTick(measure),
  { immediate: true },
)
</script>
