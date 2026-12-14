<!-- The side panel's sections in Arrange page mode, as outlined one-line cards (ArrangeCard) in three groups parted by two lines. Above the first line are the sections kept at the top while the panel scrolls; the line reads "Drag above this line to keep at top" while none is, else "Stays at top while scrolling". Under the "Hidden" line are the hidden sections, which keep their places in the order. Drag a card across a line to keep it at the top or not, or to hide or show it. When the team's script sets the order in code, a card can still cross the lines but not change places. -->
<template>
  <div class="flex flex-col pb-6">
    <template v-for="group in groups" :key="group.key">
      <div
        v-if="group.line"
        class="flex h-5 items-center gap-2 pl-4 pr-2 text-base text-ink-gray-5"
        :class="group.key === 'rest' ? 'mt-2.5' : 'mt-4'"
        :data-line="group.key"
      >
        <span
          :class="group.line.icon"
          class="size-4 shrink-0"
          aria-hidden="true"
        />
        <span class="whitespace-nowrap">{{ group.line.text }}</span>
        <span class="h-px flex-1 bg-outline-gray-2" />
      </div>
      <Draggable
        :modelValue="group.items"
        itemKey="name"
        group="panel-sections"
        :sort="group.key !== 'hidden' && !list.isOrderCode"
        :emptyInsertThreshold="24"
        class="flex min-h-3 flex-col gap-2 px-2"
        :class="
          !group.items.length
            ? 'customize-drop-empty'
            : group.key === 'top'
              ? 'pt-1.5'
              : 'pt-2.5'
        "
        :data-group="group.key"
        v-bind="drag.options"
        @start="drag.onStart"
        @unchoose="drag.onUnchoose"
        @end="drag.onEnd"
        @update:modelValue="(items) => drag.onUpdate(items, group.key)"
      >
        <template #item="{ element: item }">
          <ArrangeCard
            :list="list"
            :name="item.name"
            :scope="scope"
            :editFields="item.name === FIELDS_BLOCK ? editFields : null"
          />
        </template>
      </Draggable>
    </template>
  </div>
</template>

<script setup>
import ArrangeCard from '@/components/GenericRecord/customize/ArrangeCard.vue'
import { useSortDrag } from '@/components/GenericRecord/customize/useSortDrag'
import { FIELDS_BLOCK } from '@/utils/fieldsBlock'
import { computed } from 'vue'
import Draggable from 'vuedraggable'

const props = defineProps({
  /** The side panel sections, a LayoutList. */
  list: { type: Object, required: true },
  /** 'me' or 'everyone'. */
  scope: { type: String, required: true },
  /** Opens the Customize dialog on the side panel's fields; none for a user who cannot edit them. */
  editFields: { type: Function, default: null },
})

const groups = computed(() => {
  const top = props.list.getPlacedBySticky(true)
  return [
    { key: 'top', items: top },
    {
      key: 'rest',
      items: props.list.getPlacedBySticky(false),
      line: {
        icon: 'lucide-arrow-up-to-line',
        text: top.length
          ? __('Stays at top while scrolling')
          : __('Drag above this line to keep at top'),
      },
    },
    {
      key: 'hidden',
      items: props.list.hiddenItems,
      line: { icon: 'lucide-eye-off', text: __('Hidden') },
    },
  ]
})

// a drop gives the new names of the group it changed; a drag across a line
// changes two, one after the other
const drag = useSortDrag((names, key) => {
  const current = Object.fromEntries(
    groups.value.map((group) => [
      group.key,
      group.items.map((item) => item.name),
    ]),
  )
  const next = { ...current, [key]: names }
  for (const other of Object.keys(current))
    if (other !== key)
      next[other] = current[other].filter((name) => !names.includes(name))
  props.list.arrange(next.top, next.rest, next.hidden)
})
</script>
