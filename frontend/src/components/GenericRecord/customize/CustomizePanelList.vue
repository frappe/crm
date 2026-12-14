<!-- The side panel's sections in Arrange page mode: each is one outlined card, one line high and never the section's body, so the list keeps its shape before, during and after a drag; gaps, not lines, part the cards. The sections kept at the top come first, then a line "Stays at top while scrolling", then the others. Drag the card to move the section (a grab cursor says so, unless a script sets the order); a card dragged across the line is kept at the top, or no longer. A card is the title on the page's section-title lane, then muted on the right a field section's count and "Starts collapsed" when set ("6 fields · Starts collapsed"), and ⋯, muted until the card is hovered (Move up, Move down, Keep at top, Starts collapsed, Edit fields… on a field section, Hide; a right-click opens it too). A section this record does not show is a dashed card with no fill that says when it shows. "+ Add section" ends the list. -->
<template>
  <div class="flex flex-col">
    <template v-for="group in groups" :key="group.key">
      <Draggable
        :modelValue="group.items"
        itemKey="name"
        group="panel-sections"
        :disabled="list.isOrderCode"
        :emptyInsertThreshold="20"
        class="flex min-h-2 flex-col gap-2 px-2 pt-2.5"
        :class="group.key === 'top' && 'pb-2.5'"
        :data-group="group.key"
        v-bind="drag.options"
        @start="drag.onStart"
        @end="drag.onEnd"
        @update:modelValue="(items) => drag.onUpdate(items, group.key)"
      >
        <template #item="{ element: item }">
          <!-- the title's 7px inset and the border put it on the 16px lane -->
          <div
            data-drag-handle
            class="customize-card group flex h-9 min-w-0 items-center gap-1.5 rounded-4 border pl-[7px] pr-0.5"
            :class="[
              list.isConditional(item.name)
                ? 'border-dashed border-outline-gray-3'
                : 'border-outline-gray-2 bg-surface-base hover:border-outline-gray-3',
              !list.isOrderCode && 'cursor-grab',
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
      <!-- the line the page draws under the kept-at-top group; a card dragged across it moves there -->
      <div
        v-if="group.key === 'top'"
        data-top-line
        class="flex h-5 items-center gap-2 pl-4 pr-2 text-base text-ink-gray-5"
      >
        <span
          class="lucide-arrow-up-to-line size-4 shrink-0"
          aria-hidden="true"
        />
        <span class="whitespace-nowrap">
          {{ __('Stays at top while scrolling') }}
        </span>
        <span class="h-px flex-1 bg-outline-gray-2" />
      </div>
    </template>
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
import { computed, ref } from 'vue'
import Draggable from 'vuedraggable'

const props = defineProps({
  /** The side panel sections, a LayoutList. */
  list: { type: Object, required: true },
  /** A field section's field count by its name, as the Side Panel layout has them now. */
  fieldCounts: { type: Object, default: () => ({}) },
})

const emit = defineEmits(['editFields'])

const menuFor = ref(null)

const groups = computed(() => [
  { key: 'top', items: props.list.getPlacedBySticky(true) },
  { key: 'rest', items: props.list.getPlacedBySticky(false) },
])

// a drop gives the new names of the group it changed; a drag across the line
// changes both, one after the other
const drag = useSortDrag((names, key) => {
  const [top, rest] = groups.value.map((group) =>
    group.items.map((item) => item.name),
  )
  if (key === 'top')
    props.list.arrange(
      names,
      rest.filter((name) => !names.includes(name)),
    )
  else
    props.list.arrange(
      top.filter((name) => !names.includes(name)),
      names,
    )
})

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
