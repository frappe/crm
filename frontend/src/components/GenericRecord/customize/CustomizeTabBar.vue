<!-- The tab bar in Arrange page mode, one line as the page's own: each tab is a chip with a grip to drag it, its label to preview it, and ⋯ on hover (Move left, Move right, Hide; a right-click opens it too). A tab this record does not show has a dashed outline and says when it shows. "+ Add tab" sits outside the part that scrolls. -->
<template>
  <div class="flex shrink-0 items-center gap-1 border-b pr-5">
    <div class="relative min-w-0 flex-1">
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
          <Tooltip :text="tab.reason" :disabled="!list.isConditional(tab.name)">
            <div
              class="group relative flex h-7.5 shrink-0 cursor-pointer select-none items-center gap-1 rounded-lg pl-1.5 text-base focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-outline-gray-3"
              :class="getChipClass(tab)"
              :data-tab="tab.name"
              role="tab"
              tabindex="0"
              :aria-selected="tab.name === previewTab"
              @click="emit('preview', tab.name)"
              @keydown.enter.self="emit('preview', tab.name)"
              @contextmenu.prevent="menuFor = tab.name"
            >
              <span
                v-if="!list.isOrderCode"
                data-drag-handle
                class="lucide-grip-vertical size-4 shrink-0 cursor-grab text-ink-gray-4 group-hover:text-ink-gray-7"
                :aria-label="__('Drag {0}', [tab.label])"
              />
              <span
                v-else-if="typeof tab.icon === 'string'"
                class="size-4 shrink-0 text-ink-gray-6"
                :class="tab.icon"
                aria-hidden="true"
              />
              <span class="whitespace-nowrap">{{ tab.label }}</span>
              <ItemMenu
                :list="list"
                :item="tab"
                buttonClass="opacity-0 group-hover:opacity-100 focus-visible:opacity-100"
                :open="menuFor === tab.name"
                @update:open="(open) => (menuFor = open ? tab.name : null)"
              />
            </div>
          </Tooltip>
        </template>
      </Draggable>
      <div
        v-if="hidden.start"
        class="pointer-events-none absolute inset-y-0 left-0 w-8 bg-gradient-to-l from-transparent to-surface-base"
        aria-hidden="true"
      />
      <div
        v-if="hidden.end"
        class="pointer-events-none absolute inset-y-0 right-0 w-8 bg-gradient-to-r from-transparent to-surface-base"
        aria-hidden="true"
      />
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
      ? 'font-medium text-ink-gray-9 after:absolute after:inset-x-1.5 after:-bottom-[7px] after:h-px after:bg-ink-gray-9'
      : 'text-ink-gray-7',
    props.list.isConditional(tab.name) &&
      'text-ink-gray-5 outline-dashed outline-1 -outline-offset-1 outline-outline-gray-3',
  ]
}
</script>
