<!-- The tab bar in Arrange page mode, one line as the page's own: each tab is a chip with a grip and its label. Drag the grip to move the tab; a click on the grip (Enter from the keyboard) or a right-click on the chip opens its menu (Move left, Move right, Hide); a click on the label previews the tab. A tab this record does not show has a dashed outline and says when it shows. "+ Add tab" sits outside the part that scrolls. -->
<template>
  <div
    class="flex shrink-0 items-center gap-1 border-b pr-5"
    :class="list.isLocked && '[&_[data-drag-handle]]:opacity-40'"
    :inert="list.isLocked || undefined"
  >
    <div class="relative min-w-0 flex-1">
      <!-- each chip is its item's root: Draggable marks the root it drags -->
      <Draggable
        ref="row"
        :modelValue="list.placed"
        itemKey="name"
        :disabled="list.isOrderCode"
        class="flex h-[45px] items-center gap-0.5 overflow-x-auto px-3 [scrollbar-width:none] [&::-webkit-scrollbar]:h-0"
        v-bind="drag.options"
        @start="drag.onStart"
        @end="drag.onEnd"
        @update:modelValue="drag.onUpdate"
        @scroll.passive="measure"
      >
        <template #item="{ element: tab }">
          <div
            class="relative flex h-7.5 shrink-0 cursor-pointer select-none items-center gap-0.5 rounded-4 border border-transparent pl-px pr-2 text-base transition-colors duration-500 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-outline-gray-3"
            :class="getChipClass(tab)"
            :data-tab="tab.name"
            role="tab"
            tabindex="0"
            :aria-selected="tab.name === previewTab"
            @click="emit('preview', tab.name)"
            @keydown.enter.self="emit('preview', tab.name)"
            @contextmenu.prevent="menuFor = tab.name"
          >
            <Button
              data-drag-handle
              variant="ghost"
              size="xs"
              icon="lucide-grip-vertical"
              class="cursor-grab"
              :label="__('{0}: drag to move, click for options', [tab.label])"
              :tooltip="getGripTooltip(list)"
              @click.stop="menuFor = tab.name"
            />
            <Tooltip
              :text="tab.reason"
              :disabled="!list.isConditional(tab.name)"
            >
              <span class="whitespace-nowrap">{{ tab.label }}</span>
            </Tooltip>
            <!-- anchors the menu under the chip; the grip opens it -->
            <ItemMenu
              :list="list"
              :item="tab"
              align="start"
              :open="menuFor === tab.name"
              @update:open="(open) => (menuFor = open ? tab.name : null)"
            >
              <span
                class="pointer-events-none absolute inset-0"
                aria-hidden="true"
              />
            </ItemMenu>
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
import { getGripTooltip } from '@/components/GenericRecord/customize/pageItems'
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
  /** The tab whose body shows under the bar. */
  previewTab: { type: String, default: '' },
})

const emit = defineEmits(['preview'])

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

function getChipClass(tab) {
  const isPreview = tab.name === props.previewTab
  return [
    isPreview
      ? 'font-medium text-ink-gray-9 after:absolute after:inset-x-1.5 after:-bottom-[8px] after:h-px after:bg-ink-gray-9'
      : 'text-ink-gray-7',
    props.list.isConditional(tab.name) &&
      'border-dashed !border-outline-gray-3 text-ink-gray-5',
    // a tab Flow just changed lights up on its own shape
    props.list.lit.includes(tab.name) && 'bg-surface-blue-2',
  ]
}
</script>
