<!-- A split view's list of records. The page's list controls draw into
     #split-rail-controls and keeps owning the rows, filters, sort and paging. -->
<template>
  <div class="flex min-h-0 flex-1 flex-col">
    <div id="split-rail-controls" class="min-h-12.5 shrink-0" />
    <div
      v-if="loading"
      class="min-h-0 flex-1 overflow-hidden border-t border-outline-gray-1"
      aria-busy="true"
    >
      <div
        v-for="index in SKELETON_ROWS"
        :key="index"
        class="flex h-[72px] items-center gap-3 border-b border-outline-gray-1 px-3"
      >
        <Skeleton v-if="avatar" class="size-7 shrink-0 rounded-full" />
        <div class="flex min-w-0 flex-1 flex-col gap-3">
          <Skeleton
            class="h-3 rounded-1"
            :class="index % 2 ? 'w-1/2' : 'w-2/3'"
          />
          <Skeleton
            class="h-2.5 rounded-1"
            :class="index % 3 ? 'w-3/4' : 'w-1/2'"
          />
        </div>
        <Skeleton class="h-3 w-12 shrink-0 self-start rounded-1 mt-[18px]" />
      </div>
    </div>
    <nav
      v-else-if="rows.length"
      ref="rowsEl"
      class="flex min-h-0 flex-1 flex-col overflow-y-auto border-t border-outline-gray-1"
      :aria-label="__(name)"
    >
      <SplitRailRow
        v-for="row in rows"
        :key="row.name"
        :row="row"
        :to="getRoute(row.name)"
        :selected="row.name === selected"
        :dirty="isDirty(row.name)"
      />
    </nav>
    <div
      v-else
      class="flex min-h-0 flex-1 flex-col overflow-y-auto border-t border-outline-gray-1"
    >
      <slot name="empty" />
    </div>
    <div
      class="flex h-11 shrink-0 items-center justify-between gap-2 border-t border-outline-gray-1 px-3"
    >
      <Skeleton v-if="loading" class="h-3 w-16 rounded-1" />
      <template v-else>
        <Button
          v-if="totalCapped || rowCount < totalCount"
          :label="__('Load More')"
          :loading="loadingMore"
          @click="emit('loadMore')"
        />
        <span class="ml-auto text-sm tabular-nums text-ink-gray-5">
          {{ __('{0} of {1}', [rowCount, totalLabel]) }}
        </span>
      </template>
    </div>
  </div>
</template>

<script setup>
import SplitRailRow from '@/components/SplitView/SplitRailRow.vue'
import { Skeleton } from 'frappe-ui'
import { computed, ref, watch } from 'vue'

const SKELETON_ROWS = 12

const props = defineProps({
  // the page's plural name, such as "Leads"
  name: { type: String, required: true },
  // rows from getRailRow
  rows: { type: Array, required: true },
  selected: { type: String, default: '' },
  getRoute: { type: Function, required: true },
  /** Whether a row's record has unsaved edits. */
  isDirty: { type: Function, default: () => false },
  loading: { type: Boolean, default: false },
  loadingMore: { type: Boolean, default: false },
  rowCount: { type: Number, default: 0 },
  totalCount: { type: Number, default: 0 },
  // the total is a floor: more records match than were counted
  totalCapped: { type: Boolean, default: false },
  // whether rows have an avatar, so the skeleton rows match them
  avatar: { type: Boolean, default: true },
})

const emit = defineEmits(['loadMore'])

const rowsEl = ref(null)

const totalLabel = computed(
  () => props.totalCount.toLocaleString() + (props.totalCapped ? '+' : ''),
)

// a record opened from its URL may sit below the fold
watch(
  () => [props.selected, rowsEl.value],
  () =>
    rowsEl.value
      ?.querySelector('[aria-current="page"]')
      ?.scrollIntoView({ block: 'nearest' }),
  { flush: 'post' },
)
</script>
