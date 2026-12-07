<!-- The summary's table on frappe-ui's list, as the generic list draws it: a header that sorts, a row per group that opens its records, Show more, and a Total over every group. -->
<template>
  <ScrollArea
    orientation="both"
    viewportClass="overscroll-y-none"
    class="min-h-0 flex-1"
  >
    <List
      divider="full"
      :columns="tracks"
      :rowHeight="40"
      class="flex w-max min-w-full flex-col px-3 [--list-row-padding-x:0.5rem]"
    >
      <ListHeader class="sticky top-0 z-10 bg-surface-base">
        <template v-for="column in columns" :key="column.key">
          <ListHeaderCellSort
            v-if="column.sortable"
            :direction="getDirection(column.key)"
            :align="column.numeric ? 'end' : 'start'"
            @click="summary.sortBy(column.key)"
          >
            {{ column.label }}
          </ListHeaderCellSort>
          <ListHeaderCell v-else class="justify-end">
            {{ column.label }}
          </ListHeaderCell>
        </template>
      </ListHeader>
      <template v-if="loading">
        <ListRow v-for="index in 6" :key="index">
          <ListCell v-for="column in columns" :key="column.key">
            <Skeleton class="h-3 w-full rounded-1" />
          </ListCell>
        </ListRow>
      </template>
      <template v-else>
        <ListRow
          v-for="group in summary.groups.value"
          :key="String(group.value)"
          :value="String(group.value)"
          :route="summary.getGroupRoute(group)"
          :aria-label="getOpenLabel(group)"
        >
          <ListCell class="gap-3">
            <SummaryGroupLabel
              class="text-base"
              :group="group"
              :label="summary.getGroupLabel(group)"
              :groupField="groupField"
              :statusDots="summary.statusDots.value"
            />
            <Badge
              class="hidden shrink-0 [[data-slot=list-row]:focus-visible_&]:inline-flex [[data-slot=list-row]:hover_&]:inline-flex"
              variant="outline"
              :label="getOpenLabel(group)"
            />
          </ListCell>
          <ListCell
            v-for="column in numberColumns"
            :key="column.key"
            class="justify-end gap-4"
          >
            <Progress
              v-if="column.key === barColumn"
              class="flex-1"
              size="sm"
              :value="getBar(group)"
            />
            <span
              class="truncate text-base"
              :class="
                column.key === 'share' ? 'text-ink-gray-5' : 'text-ink-gray-8'
              "
            >
              {{ getCellText(group, column) }}
            </span>
          </ListCell>
        </ListRow>
      </template>
      <div
        v-if="summary.hasMore.value && !loading"
        class="flex items-center justify-between gap-4 px-2 py-3"
      >
        <span class="text-p-sm text-ink-gray-5">{{ showingLabel }}</span>
        <Button
          :label="__('Show {0} more', [nextPageLength])"
          :loading="summary.loadingMore.value"
          @click="summary.showMore"
        />
      </div>
      <ListRow class="sticky bottom-0 z-10 bg-surface-base">
        <ListCell>
          <span class="text-base-medium text-ink-gray-9">{{ totalLabel }}</span>
        </ListCell>
        <ListCell
          v-for="column in numberColumns"
          :key="column.key"
          class="justify-end"
        >
          <Skeleton v-if="loading" class="h-3 w-12 rounded-1" />
          <span v-else class="text-base-medium text-ink-gray-9">
            {{ getCellText(total, column) }}
          </span>
        </ListCell>
      </ListRow>
    </List>
  </ScrollArea>
</template>

<script setup>
import SummaryGroupLabel from '@/components/SummaryView/SummaryGroupLabel.vue'
import { SUMMARY_PAGE_LENGTH } from '@/composables/genericListView'
import { getDoctypeLabel } from '@/utils/doctypeRoutes'
import {
  formatSummaryValue,
  getBarWidth,
  getShare,
  getValueHeader,
  parseOrder,
} from '@/utils/summaryView'
import { Badge, Progress, ScrollArea, Skeleton } from 'frappe-ui'
import {
  List,
  ListCell,
  ListHeader,
  ListHeaderCell,
  ListHeaderCellSort,
  ListRow,
} from 'frappe-ui/list'
import { computed } from 'vue'

const props = defineProps({
  // useSummaryView's answer
  summary: { type: Object, required: true },
  loading: { type: Boolean, default: false },
})

const { summary } = props
const response = computed(() => summary.response.value || {})
const groupField = computed(() => summary.groupField.value)
const values = computed(() => response.value.values || [])
const total = computed(() => response.value.total || { count: 0, values: [] })

const numberColumns = computed(() => [
  {
    key: 'count',
    label: getDoctypeLabel(summary.doctype),
    numeric: true,
    sortable: true,
  },
  ...values.value.map((value, index) => ({
    key: `value_${index}`,
    label: getValueHeader(value, summary.fields.value),
    numeric: true,
    sortable: true,
    value,
  })),
  { key: 'share', label: __('Share'), numeric: true },
])

const columns = computed(() => [
  {
    key: 'label',
    // the setup's field, so the header changes with the grouping, before its answer
    label: summary.groupLabel.value,
    sortable: true,
  },
  ...numberColumns.value,
])

// the bar and Share follow the first value, else the count
const barColumn = computed(() => (values.value.length ? 'value_0' : 'count'))
const tracks = computed(() => columns.value.map((c) => getTrack(c.key)))

function getTrack(key) {
  if (key === 'label') return 'minmax(16rem, 1.5fr)'
  if (key === barColumn.value) return 'minmax(14rem, 1.5fr)'
  if (key === 'count') return '6rem'
  if (key === 'share') return '5rem'
  return '9rem'
}

function getDirection(key) {
  const [column, direction] = parseOrder(summary.setup.value?.order)
  return column === key ? direction : null
}

function getBarNumber(row) {
  return barColumn.value === 'count' ? row.count : row.values?.[0]
}

const largest = computed(() =>
  Math.max(0, ...summary.groups.value.map((group) => getBarNumber(group) || 0)),
)

function getBar(group) {
  return getBarWidth(getBarNumber(group), largest.value)
}

function getCellText(row, column) {
  if (column.key === 'count') return String(row.count ?? '')
  if (column.key === 'share') {
    return getShare(getBarNumber(row), getBarNumber(total.value))
  }
  const index = Number(column.key.slice('value_'.length))
  return formatSummaryValue(row.values?.[index], column.value)
}

function getOpenLabel(group) {
  return __('Open {0}', [summary.getRecordsLabel(group.count)])
}

const nextPageLength = computed(() =>
  Math.min(
    SUMMARY_PAGE_LENGTH,
    response.value.group_count - summary.groups.value.length,
  ),
)
const showingLabel = computed(() =>
  __('Showing {0} of {1} groups', [
    summary.groups.value.length,
    response.value.group_count,
  ]),
)
const totalLabel = computed(() =>
  response.value.has_more
    ? __('Total (all {0})', [response.value.group_count])
    : __('Total'),
)
</script>
