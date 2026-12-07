<!-- Kanban at phone width: stage tabs with counts, the open stage's total, then a swipe pager, one stage per page. -->
<template>
  <div ref="root" class="relative flex flex-col">
    <div
      class="sticky top-0 z-10 flex flex-col border-b border-outline-gray-1 bg-surface-base"
    >
      <div class="flex gap-1 overflow-x-auto px-2" role="tablist">
        <button
          v-for="(stage, index) in stages"
          :key="stage.column.name"
          ref="tabs"
          type="button"
          role="tab"
          :data-stage="stage.column.name"
          :aria-selected="page === index"
          class="flex h-10 shrink-0 items-center gap-1.5 border-b-2 px-2 text-base transition-colors"
          :class="tabClass(stage, index)"
          @click="goTo(index)"
        >
          <IndicatorIcon :class="dotClass(stage, index)" />
          {{ labelOf(stage) }}
          <span
            class="text-sm tabular-nums"
            :class="page === index ? 'text-ink-gray-6' : 'text-ink-gray-4'"
          >
            {{ stage.column.all_count }}
          </span>
        </button>
      </div>
      <div
        v-if="
          currentStage &&
          !drag &&
          isColumnTotalShown(currentStage.column_total, totalInfo)
        "
        class="flex h-10 items-center justify-between gap-3 px-4 text-base"
      >
        <span class="truncate text-ink-gray-6">{{ totalInfo.label }}</span>
        <span class="shrink-0 tabular-nums text-ink-gray-9">
          {{ formatColumnTotal(currentStage.column_total, totalInfo) }}
        </span>
      </div>
      <p v-if="drag" class="px-4 pb-2 text-sm text-ink-gray-6">
        {{ __('Hover a column to open it, then let go to drop the card') }}
      </p>
    </div>
    <div
      ref="pager"
      class="flex snap-x snap-mandatory items-start overscroll-x-contain"
      :class="drag ? 'overflow-x-hidden' : 'overflow-x-auto'"
      @scroll.passive="onSwipe"
    >
      <section
        v-for="stage in stages"
        :key="stage.column.name"
        class="flex w-full shrink-0 snap-start flex-col gap-2 px-3 pb-6 pt-3"
        :aria-label="labelOf(stage)"
      >
        <div
          v-for="record in stage.data"
          :key="record.name"
          class="select-none [-webkit-touch-callout:none]"
          :class="{ 'opacity-40': drag?.record.name === record.name }"
          @pointerdown="(event) => press(event, record)"
          @click.capture="swallowClick"
          @contextmenu.prevent
        >
          <PhoneKanbanCard
            :record="record"
            :route="getDoctypeRoute(doctype, record.name)"
            :titleField="kanban.title_field"
            :fields="cardColumns"
            :cellOptions="cellOptions"
            :moveOptions="moveOptions(record, stage)"
          />
        </div>
        <p
          v-if="!stage.data.length"
          class="py-10 text-center text-sm text-ink-gray-5"
        >
          {{ __('Nothing in {0}', [labelOf(stage)]) }}
        </p>
        <Button
          v-if="stage.column.count < stage.column.all_count"
          :label="__('Load More')"
          @click="actions.loadMore(stage.column.name)"
        />
        <Button
          v-if="canCreate"
          class="self-start"
          variant="ghost"
          iconLeft="lucide-plus"
          :label="__('New in {0}', [labelOf(stage)])"
          @click="emit('create', { [kanban.column_field]: stage.column.name })"
        />
      </section>
    </div>
    <div
      v-if="drag"
      class="pointer-events-none absolute z-20 w-[70%] -translate-x-1/2 -translate-y-1/2 rotate-2 rounded-6 border border-outline-gray-2 bg-surface-elevation-2 px-3 py-2.5 shadow-xl"
      :style="{ left: `${drag.x}px`, top: `${drag.y}px` }"
      aria-hidden="true"
    >
      <span class="block truncate text-base-medium text-ink-gray-9">
        {{ drag.record[kanban.title_field] || drag.record.name }}
      </span>
      <span class="block truncate text-sm text-ink-gray-5">
        {{ __('Move to {0}', [labelOf(dropStage)]) }}
      </span>
    </div>
  </div>
</template>

<script setup>
import IndicatorIcon from '@/components/Icons/IndicatorIcon.vue'
import PhoneKanbanCard from '@/components/Kanban/phone/PhoneKanbanCard.vue'
import { useCardDrag } from '@/components/Kanban/phone/useCardDrag'
import { useGenericKanbanActions } from '@/composables/genericKanbanView'
import { colors, parseColor } from '@/utils'
import { getDoctypeRoute } from '@/utils/doctypeRoutes'
import { getLinkTitle } from '@/utils/genericList'
import { moveKanbanCard } from '@/utils/genericListPhone'
import {
  formatColumnTotal,
  isColumnTotalShown,
} from '@/utils/kanbanColumnTotal'
import { computed, nextTick, ref, triggerRef } from 'vue'

const props = defineProps({
  view: { type: Object, required: true },
  fields: { type: Array, default: () => [] },
  // linkTitles, meta and formatters, as GenericCell takes them
  cellOptions: { type: Object, default: () => ({}) },
  canCreate: { type: Boolean, default: false },
})

const emit = defineEmits(['create'])

const { doctype } = props.view
const actions = useGenericKanbanActions(props.view)
const root = ref(null)
const pager = ref(null)
const tabs = ref([])
const page = ref(0)

const kanban = computed(() => props.view.kanban.value?.data || {})
const stages = computed(() =>
  (kanban.value.data || []).filter((stage) => !stage.column.delete),
)
const currentStage = computed(() => stages.value[page.value])
// what each stage totals; null shows no total line
const totalInfo = computed(() => kanban.value.column_total || null)
const columnField = computed(() =>
  props.fields.find((f) => f.fieldname === kanban.value.column_field),
)
// up to three card fields, never the one the board splits by
const cardColumns = computed(() =>
  (kanban.value.data?.[0]?.fields || [])
    .filter((name) => name !== kanban.value.column_field && name !== 'name')
    .slice(0, 3)
    .map((name) => {
      const field = props.fields.find((f) => f.fieldname === name)
      return { key: name, type: field?.fieldtype, options: field?.options }
    }),
)

const { drag, overStage, press, swallowClick } = useCardDrag({
  root,
  getPage: () => page.value,
  goTo,
  stageIndex: (name) => stages.value.findIndex((s) => s.column.name === name),
  onDrop: (record, stage) =>
    moveTo(record, stage || stages.value[page.value]?.column.name),
})

const dropStage = computed(
  () =>
    stages.value.find((s) => s.column.name === overStage.value) ||
    stages.value[page.value],
)

function labelOf(stage) {
  const name = stage?.column.name ?? ''
  if (columnField.value?.fieldtype !== 'Link') return __(name)
  return getLinkTitle(
    columnField.value.options,
    name,
    props.cellOptions.linkTitles,
  )
}

function tabClass(stage, index) {
  const selected = page.value === index
  const hovered = drag.value && overStage.value === stage.column.name
  return [
    selected
      ? 'border-outline-gray-9 text-ink-gray-9'
      : 'border-transparent text-ink-gray-5',
    hovered ? 'bg-surface-gray-3 text-ink-gray-9' : '',
  ]
}

function dotClass(stage, index) {
  return parseColor(stage.column.color || colors[index % colors.length])
}

function onSwipe() {
  const element = pager.value
  if (!element?.clientWidth) return
  const next = Math.round(element.scrollLeft / element.clientWidth)
  if (next === page.value) return
  page.value = next
  tabs.value[next]?.scrollIntoView({ block: 'nearest', inline: 'nearest' })
}

function goTo(index) {
  if (index < 0 || index >= stages.value.length) return
  page.value = index
  const element = pager.value
  element?.scrollTo({ left: index * element.clientWidth, behavior: 'smooth' })
}

function moveOptions(record, current) {
  return stages.value.map((stage) => ({
    label: labelOf(stage),
    selected: stage === current,
    onClick: () => moveTo(record, stage.column.name),
  }))
}

function moveTo(record, to) {
  if (!moveKanbanCard(stages.value, record.name, to)) return
  // the board is a shallow ref; the move shows before the reload
  triggerRef(props.view.kanban)
  actions.update({ item: record.name, to })
  const index = stages.value.findIndex((s) => s.column.name === to)
  nextTick(() => goTo(index))
}
</script>
