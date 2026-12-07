<!-- The Summary view at phone width: the control row, the setup in one line that opens its sheet, rows as the phone list draws them, and the Total below. -->
<template>
  <PhoneListControls
    :view="view"
    viewType="summary"
    :menu="menu"
    :fields="summary.fields.value"
  >
    <DropdownSheet
      v-if="setup"
      :options="summary.orderOptions.value"
      :title="__('Order')"
    >
      <Button
        size="sm"
        variant="ghost"
        class="max-w-[9rem]"
        iconLeft="lucide-arrow-up-down"
        :label="summary.orderLabel.value"
      />
    </DropdownSheet>
  </PhoneListControls>
  <div v-if="setup" class="px-4 pb-1 pt-3">
    <DropdownSheet :options="setupOptions" :title="__('Summary')">
      <Button
        size="lg"
        class="w-full !justify-start"
        iconLeft="lucide-sigma"
        iconRight="lucide-chevron-right"
        :label="sentence"
      />
    </DropdownSheet>
  </div>
  <div
    v-if="summary.isEmpty.value"
    class="flex flex-col items-center gap-3 px-8 pt-[14vh] text-center"
  >
    <div class="rounded-full bg-surface-gray-2 p-3 text-ink-gray-5">
      <span class="lucide-sigma block size-6" aria-hidden="true" />
    </div>
    <p class="text-base-medium text-ink-gray-8">
      {{ summary.emptyTitle.value }}
    </p>
    <p class="text-p-sm text-ink-gray-5">
      {{ summary.emptyDescription.value }}
    </p>
    <Button
      v-if="summary.isFiltered.value"
      iconLeft="lucide-x"
      :label="__('Clear filters')"
      @click="conditions = []"
    />
  </div>
  <PullToRefresh v-else :onRefresh="refresh" class="min-h-0 flex-1">
    <div
      v-if="summary.loading.value"
      class="flex flex-col divide-y divide-outline-gray-1"
      :aria-label="__('Loading')"
    >
      <div
        v-for="i in 7"
        :key="i"
        class="flex h-15 flex-col justify-center gap-2.5 px-4"
      >
        <div class="flex items-center gap-3">
          <Skeleton
            class="h-3.5"
            :style="{ width: `${6 + ((i * 3) % 5)}rem` }"
          />
          <Skeleton class="ms-auto h-3.5 w-16" />
        </div>
        <Skeleton class="h-1 w-full" />
      </div>
    </div>
    <div v-else class="flex flex-col divide-y divide-outline-gray-1">
      <RouterLink
        v-for="group in summary.groups.value"
        :key="String(group.value)"
        :to="summary.getGroupRoute(group)"
        class="flex min-h-15 flex-col justify-center gap-2.5 px-4 py-2.5 hover:bg-surface-gray-1 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-outline-gray-3"
        :aria-label="__('Open {0}', [summary.getRecordsLabel(group.count)])"
      >
        <span class="flex items-center gap-3">
          <SummaryGroupLabel
            class="flex-1 text-base-medium"
            :group="group"
            :label="summary.getGroupLabel(group)"
            :groupField="summary.groupField.value"
            :statusDots="summary.statusDots.value"
          />
          <span
            v-for="(cell, index) in getCells(group)"
            :key="index"
            class="shrink-0 text-end text-base"
            :class="cell.class"
          >
            {{ cell.text }}
          </span>
        </span>
        <Progress size="sm" :value="getBar(group)" />
      </RouterLink>
      <div v-if="summary.hasMore.value" class="flex justify-center py-4">
        <Button
          :label="__('Show more')"
          :loading="summary.loadingMore.value"
          @click="summary.showMore"
        />
      </div>
    </div>
  </PullToRefresh>
  <div
    v-if="!summary.isEmpty.value"
    class="flex h-13 shrink-0 items-center gap-3 border-t border-outline-gray-2 bg-surface-base px-4"
  >
    <span class="flex-1 text-base-medium text-ink-gray-9">
      {{ __('Total') }}
    </span>
    <template v-if="!summary.loading.value">
      <span
        v-for="(cell, index) in getCells(total)"
        :key="index"
        class="shrink-0 text-end text-base-medium"
        :class="cell.class"
      >
        {{ cell.text }}
      </span>
    </template>
  </div>
</template>

<script setup>
import DropdownSheet from '@/components/DropdownSheet.vue'
import PhoneListControls from '@/components/ListViews/phone/PhoneListControls.vue'
import PullToRefresh from '@/components/PullToRefresh.vue'
import SummaryGroupLabel from '@/components/SummaryView/SummaryGroupLabel.vue'
import {
  formatSummaryValue,
  getBarWidth,
  getSentence,
  getValueLabel,
} from '@/utils/summaryView'
import { Progress, Skeleton } from 'frappe-ui'
import { computed } from 'vue'

const props = defineProps({
  // useGenericListView's answer
  view: { type: Object, required: true },
  // the view crumb's menu: the view types and saved views
  menu: { type: Object, required: true },
  // useSummaryView's answer
  summary: { type: Object, required: true },
})

const { conditions } = props.view
const { summary } = props
const setup = computed(() => summary.setup.value)

const sentence = computed(() => getSentence(setup.value, summary.fields.value))
const values = computed(() => summary.response.value?.values || [])
const total = computed(() => summary.response.value?.total || { values: [] })
// the first value, else the count, draws the bar
const hasValue = computed(() => values.value.length > 0)

// the sheet's rows: Values, Group by and Order, each opening its own step
const setupOptions = computed(() => [
  {
    label: __('Values'),
    description: [
      __('Count'),
      ...setup.value.values.map((v) => getValueLabel(v, summary.fields.value)),
    ].join(', '),
    submenu: getValuesStep(),
  },
  {
    label: __('Group by'),
    description: summary.groupLabel.value,
    submenu: summary.menus.groupBy.value,
  },
  {
    label: __('Order'),
    description: summary.orderLabel.value,
    submenu: summary.orderOptions.value,
  },
])

function getValuesStep() {
  const add = summary.menus.addValue.value
  return [
    { label: __('Count'), description: __('Always shown'), disabled: true },
    ...setup.value.values.map((value, index) => ({
      label: getValueLabel(value, summary.fields.value),
      submenu: summary.menus.value(index),
    })),
    add.length && {
      label: __('Add a value'),
      icon: 'lucide-plus',
      submenu: add,
    },
  ].filter(Boolean)
}

const largest = computed(() =>
  Math.max(0, ...summary.groups.value.map(getBarNumber)),
)

function getBarNumber(row) {
  return (hasValue.value ? row.values?.[0] : row.count) || 0
}

function getBar(group) {
  return getBarWidth(getBarNumber(group), largest.value)
}

// the count, in the secondary colour beside the first value; one column fits a phone
function getCells(row) {
  if (!hasValue.value) return [{ text: String(row.count ?? '') }]
  return [
    { text: String(row.count ?? ''), class: 'w-9 text-ink-gray-5' },
    { text: formatSummaryValue(row.values?.[0], values.value[0]) },
  ]
}

function refresh() {
  props.view.load()
  return props.view.resource.promise?.catch(() => {})
}
</script>
