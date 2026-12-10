<!-- The side panel's sections in Arrange page mode: each is one row the height of a section's header, never its body, so the list keeps its shape before, during and after a drag. A row is the grip (drag it to move, click it for the menu), the title on the section label's lane, then muted on the right a field section's count and "Starts collapsed" when set ("6 fields · Starts collapsed"), and ⋯ on hover (Move up, Move down, Starts collapsed, Edit fields… on a field section, Hide; a right-click opens it too). A section this record does not show has a dashed outline that says when it shows. "+ Add section" ends the list. -->
<template>
  <div
    class="flex flex-col"
    :class="list.isLocked && '[&_[data-drag-handle]]:opacity-40'"
    :inert="list.isLocked || undefined"
  >
    <Draggable
      :modelValue="list.placed"
      itemKey="name"
      :disabled="list.isOrderCode"
      v-bind="drag.options"
      @start="drag.onStart"
      @end="drag.onEnd"
      @update:modelValue="drag.onUpdate"
    >
      <template #item="{ element: item }">
        <div
          class="group relative flex h-[42px] items-center border-t first:border-t-0"
          :data-section="item.name"
          @contextmenu.prevent="menuFor = item.name"
        >
          <!-- the grip's icon sits 6px in; the title starts on the 28px lane -->
          <Button
            data-drag-handle
            variant="ghost"
            size="xs"
            icon="lucide-grip-vertical"
            class="absolute left-0.5 top-[9px] cursor-grab"
            :label="__('{0}: drag to move, click for options', [item.label])"
            :tooltip="getGripTooltip(list)"
            @click="menuFor = item.name"
          />
          <div
            class="ml-[21px] mr-4 flex h-[30px] min-w-0 flex-1 items-center gap-1.5 rounded-4 border pl-1.5 pr-0.5 transition-colors duration-500"
            :class="[
              list.isConditional(item.name)
                ? 'border-dashed border-outline-gray-3'
                : 'border-transparent',
              // a section Flow just changed lights up on its header's shape
              list.lit.includes(item.name) && 'bg-surface-blue-2',
            ]"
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
              buttonClass="opacity-0 focus-visible:opacity-100 group-hover:opacity-100"
              @update:open="(open) => (menuFor = open ? item.name : null)"
            />
          </div>
        </div>
      </template>
    </Draggable>
    <div class="border-t px-2 py-2">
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
import { getGripTooltip } from '@/components/GenericRecord/customize/pageItems'
import { useSortDrag } from '@/components/GenericRecord/customize/useSortDrag'
import { Button, Tooltip } from 'frappe-ui'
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
