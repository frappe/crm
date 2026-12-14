<!-- The tab bar in Arrange page mode, one line as the page's own: each tab is a chip (ArrangeTabChip) that drags, and a click on one shows its content under the bar. The row ends with "Team order" and a lock when the team's script sets the order in code, then the "Hidden" menu of the hidden tabs. -->
<template>
  <div class="flex shrink-0 items-center gap-1 border-b pr-5">
    <div class="relative min-w-0 flex-1">
      <!-- each chip is its item's root: Draggable marks the root it drags -->
      <Draggable
        ref="row"
        :modelValue="list.placed"
        itemKey="name"
        :disabled="list.isOrderCode || Boolean(editing)"
        class="customize-drop-row flex h-[45px] items-center gap-1.5 overflow-x-auto px-3 [scrollbar-width:none] [&::-webkit-scrollbar]:h-0"
        v-bind="drag.options"
        @start="drag.onStart"
        @unchoose="drag.onUnchoose"
        @end="drag.onEnd"
        @update:modelValue="drag.onUpdate"
        @scroll.passive="measure"
      >
        <template #item="{ element: tab }">
          <ArrangeTabChip
            :list="list"
            :name="tab.name"
            :scope="scope"
            :selected="selected === tab.name"
            :editing="editing === tab.name"
            :editFields="editFields"
            @select="emit('update:selected', tab.name)"
            @update:editing="
              (isEditing) => (editing = isEditing ? tab.name : null)
            "
          />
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
    <Tooltip v-if="list.isOrderCode" :text="lockSentence">
      <span
        class="flex shrink-0 items-center gap-1.5 whitespace-nowrap px-1.5 text-base text-ink-gray-5"
      >
        <span class="lucide-lock size-4" aria-hidden="true" />
        {{ scope === 'me' ? __('Team order') : __('Script order') }}
      </span>
    </Tooltip>
    <span v-else class="mx-1.5 h-4 w-px bg-outline-gray-2" aria-hidden="true" />
    <HiddenItemsMenu :list="list" :emptyTooltip="__('No tab is hidden')" />
  </div>
</template>

<script setup>
import ScrollFades from '@/components/GenericRecord/ScrollFades.vue'
import ArrangeTabChip from '@/components/GenericRecord/customize/ArrangeTabChip.vue'
import HiddenItemsMenu from '@/components/GenericRecord/customize/HiddenItemsMenu.vue'
import { useSortDrag } from '@/components/GenericRecord/customize/useSortDrag'
import { useScrollEnds } from '@/composables/scrollEnds'
import { Button, Tooltip } from 'frappe-ui'
import { computed, nextTick, ref, useTemplateRef, watch } from 'vue'
import Draggable from 'vuedraggable'

const props = defineProps({
  /** The tabs, a LayoutList. */
  list: { type: Object, required: true },
  /** 'me' or 'everyone'. */
  scope: { type: String, required: true },
  /** The tab whose content shows under the bar. */
  selected: { type: String, default: null },
  /** Opens the Customize dialog on the Details tab's fields; none for a user who cannot edit them. */
  editFields: { type: Function, default: null },
})

const emit = defineEmits(['update:selected'])

const drag = useSortDrag((names) => props.list.move(names))
// the tab whose name is edited in place
const editing = ref(null)

const lockSentence = computed(() =>
  props.scope === 'me'
    ? __(
        'The team layout fixes the tab order. You can still hide and show tabs.',
      )
    : __('The page script sets the tab order in code. Change it there.'),
)

const row = useTemplateRef('row')
const rowElement = computed(() => row.value?.$el)
const { hidden, measure, scrollOn } = useScrollEnds(rowElement)
watch(
  () => props.list.placed.map((tab) => tab.name).join(),
  () => nextTick(measure),
  { immediate: true },
)
</script>
