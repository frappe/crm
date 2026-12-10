<!-- The quick actions in Arrange page mode: every action's icon on one line beside the title that scrolls sideways, as the tab bar does, dragged by the icon. A click or a right-click on it opens its menu (Move left, Move right, Hide). An action this record does not show has a dashed outline and says why. The + outside the scrolling part lists the hidden ones. On the page, the actions that do not fit still go under ⋯, so nothing here sets that. -->
<template>
  <div
    class="flex min-w-0 items-center gap-1"
    :class="list.isLocked && 'opacity-60'"
    :inert="list.isLocked || undefined"
  >
    <div class="relative min-w-0">
      <!-- each action's div is its item's root: Draggable marks the root it drags -->
      <Draggable
        ref="row"
        :modelValue="list.placed"
        itemKey="name"
        :disabled="list.isOrderCode"
        class="-m-0.5 flex items-center gap-1 overflow-x-auto p-0.5 [scrollbar-width:none] [&::-webkit-scrollbar]:h-0"
        v-bind="drag.options"
        @start="drag.onStart"
        @end="drag.onEnd"
        @update:modelValue="drag.onUpdate"
        @scroll.passive="measure"
      >
        <template #item="{ element: action }">
          <div
            class="relative shrink-0"
            :data-action="action.name"
            @contextmenu.prevent="menuFor = action.name"
          >
            <Button
              data-drag-handle
              :variant="list.isConditional(action.name) ? 'ghost' : 'subtle'"
              :icon="
                typeof action.icon === 'string' ? action.icon : 'lucide-zap'
              "
              :label="action.label"
              :tooltip="getTooltip(action)"
              class="cursor-grab transition-colors duration-500"
              :class="[
                list.isConditional(action.name) &&
                  'border border-dashed border-outline-gray-3',
                list.lit.includes(action.name) && '!bg-surface-blue-3',
              ]"
              @click="menuFor = action.name"
            />
            <!-- anchors the menu; the icon opens it, so this takes no pointer -->
            <ItemMenu
              :list="list"
              :item="action"
              align="start"
              :open="menuFor === action.name"
              @update:open="(open) => (menuFor = open ? action.name : null)"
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
    <HiddenItemsMenu
      :list="list"
      align="end"
      :ariaLabel="__('Add a quick action')"
      :emptyTooltip="__('No quick action is hidden')"
    />
  </div>
</template>

<script setup>
import HiddenItemsMenu from '@/components/GenericRecord/customize/HiddenItemsMenu.vue'
import ItemMenu from '@/components/GenericRecord/customize/ItemMenu.vue'
import { useSortDrag } from '@/components/GenericRecord/customize/useSortDrag'
import ScrollFades from '@/components/GenericRecord/ScrollFades.vue'
import { useScrollEnds } from '@/composables/scrollEnds'
import { Button } from 'frappe-ui'
import { computed, nextTick, ref, useTemplateRef, watch } from 'vue'
import Draggable from 'vuedraggable'

const props = defineProps({
  /** The quick actions, a LayoutList. */
  list: { type: Object, required: true },
})

const drag = useSortDrag((names) => props.list.move(names))
const menuFor = ref(null)

const row = useTemplateRef('row')
const { hidden, measure } = useScrollEnds(computed(() => row.value?.$el))
watch(
  () => props.list.placed.map((action) => action.name).join(),
  () => nextTick(measure),
  { immediate: true },
)

function getTooltip(action) {
  return props.list.isConditional(action.name)
    ? `${action.label} · ${action.reason}`
    : action.label
}
</script>
