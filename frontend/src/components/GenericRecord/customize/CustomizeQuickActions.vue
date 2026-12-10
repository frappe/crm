<!-- The quick actions in Arrange page mode: every action's icon in one row that wraps, dragged by the icon. A click or a right-click on it opens its menu (Move left, Move right, Hide). An action this record does not show has a dashed outline and says why. The + lists the hidden ones. On the page, the actions that do not fit still go under ⋯, so nothing here sets that. -->
<template>
  <Draggable
    :modelValue="list.placed"
    itemKey="name"
    :disabled="list.isOrderCode"
    class="flex flex-wrap items-center gap-1"
    v-bind="{ ...drag.options, draggable: '[data-action]' }"
    @start="drag.onStart"
    @end="drag.onEnd"
    @update:modelValue="drag.onUpdate"
  >
    <template #item="{ element: action }">
      <div
        class="group relative"
        :data-action="action.name"
        @contextmenu.prevent="menuFor = action.name"
      >
        <Button
          data-drag-handle
          :variant="list.isConditional(action.name) ? 'ghost' : 'subtle'"
          :icon="typeof action.icon === 'string' ? action.icon : 'lucide-zap'"
          :label="action.label"
          :tooltip="getTooltip(action)"
          class="cursor-grab"
          :class="
            list.isConditional(action.name) &&
            'outline-dashed outline-1 -outline-offset-1 outline-outline-gray-3'
          "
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
    <template #footer>
      <HiddenItemsMenu
        :list="list"
        align="start"
        :ariaLabel="__('Add a quick action')"
        :emptyTooltip="__('No quick action is hidden')"
      />
    </template>
  </Draggable>
</template>

<script setup>
import HiddenItemsMenu from '@/components/GenericRecord/customize/HiddenItemsMenu.vue'
import ItemMenu from '@/components/GenericRecord/customize/ItemMenu.vue'
import { useSortDrag } from '@/components/GenericRecord/customize/useSortDrag'
import { Button } from 'frappe-ui'
import { ref } from 'vue'
import Draggable from 'vuedraggable'

const props = defineProps({
  /** The quick actions, a LayoutList. */
  list: { type: Object, required: true },
})

const drag = useSortDrag((names) => props.list.move(names))
const menuFor = ref(null)

function getTooltip(action) {
  return props.list.isConditional(action.name)
    ? `${action.label} · ${action.reason}`
    : action.label
}
</script>
