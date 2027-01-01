<template>
  <!-- a phone's column widths are sized against this box (cqw) -->
  <div
    class="relative flex min-h-0 flex-1 flex-col px-3 max-sm:[container-type:inline-size] sm:px-5"
    @click="tableHasRowClick ? undefined : onClick($event)"
  >
    <!-- CRM's lists have a grey header bar; frappe-ui's list exposes data-slot hooks to style it.
         Group rows take the list's row hover, as a click opens their records. -->
    <GroupByTable
      class="[&_[data-slot=list-header-border]]:hidden [&_[data-slot=list-header]]:mb-2 [&_[data-slot=list-header]]:rounded-4 [&_[data-slot=list-header]]:bg-surface-gray-2 [&_[data-slot=list-row]:has([data-group-index])]:cursor-pointer [&_[data-slot=list-row]:has([data-group-index]):hover]:bg-surface-gray-1 sm:[&_[data-slot=list-row]:has([data-group-index])]:rounded-[10px]"
      :doctype="doctype"
      :groupBy="shownSettings"
      :rows="groups.rows.value"
      :totals="groups.totals.value"
      :loading="groups.loading.value"
      @update:groupBy="save"
      @rowClick="(row) => emit('rowClick', row)"
    >
      <template #cell="{ row, column, value, total }">
        <div
          class="flex items-center gap-2 truncate text-base"
          :class="[
            column.align === 'right' ? 'tabular-nums' : '',
            total ? 'font-medium text-ink-gray-9' : 'text-ink-gray-8',
          ]"
          :data-group-index="total ? undefined : groups.rows.value.indexOf(row)"
        >
          <UserAvatar
            v-if="column.options === 'User' && row[column.key]"
            :user="row[column.key]"
            size="sm"
            class="shrink-0"
          />
          <IndicatorIcon
            v-else-if="statusColor(column, row[column.key])"
            class="shrink-0"
            :class="statusColor(column, row[column.key])"
          />
          <span class="truncate">{{
            cellText(row, column, value, total)
          }}</span>
        </div>
      </template>
      <template #empty><span /></template>
    </GroupByTable>
    <!-- over the table, below its header, to centre on the visible width -->
    <div
      v-if="!groups.loading.value && !groups.rows.value.length"
      class="pointer-events-none absolute inset-x-0 bottom-0 top-10 flex items-center justify-center text-base-medium text-ink-gray-7"
    >
      {{ __('No records') }}
    </div>
  </div>
  <ListFooter
    v-if="groups.rowCount.value"
    v-model="groups.pageLength.value"
    class="border-t px-3 py-2 sm:px-5"
  >
    <!-- groups are counted up to a cap, so the total can be a floor -->
    <template #right>
      <div class="flex items-center">
        <template v-if="groups.hasNextPage.value">
          <Button :label="__('Load More')" @click="groups.loadMore" />
          <div class="mx-3 h-[80%] border-l" />
        </template>
        <div class="text-base text-ink-gray-5">
          {{ __('{0} of {1}', [groups.rowCount.value, totalLabel]) }}
        </div>
      </div>
    </template>
  </ListFooter>
</template>

<script setup lang="ts">
import UserAvatar from '@/components/UserAvatar.vue'
import IndicatorIcon from '@/components/Icons/IndicatorIcon.vue'
import { statusesStore } from '@/stores/statuses'
import { usersStore } from '@/stores/users'
import { isPhone } from '@/composables/phone'
import { getPhoneColumnWidths } from '@/utils/groupSummary'
import { formatCurrency } from '@/utils/numberFormat.js'
import { useBreakdownData } from '@/composables/breakdownData'
import { GroupByTable } from '@framework/ui/components/GroupBy'
import type {
  GroupByColumn,
  GroupBySettings,
} from '@framework/ui/components/GroupBy'
import { Button } from 'frappe-ui'
import { ListFooter } from 'frappe-ui/experimental'
import { computed } from 'vue'

const props = defineProps<{
  doctype: string
  settings: GroupBySettings
  // the list's current filters, with @me already resolved
  filters: Record<string, unknown>
}>()

// a column resize changes the grouping's saved widths, so the view saves it
const emit = defineEmits<{
  'update:settings': [settings: GroupBySettings]
  rowClick: [row: Record<string, unknown>]
}>()

// a phone keeps every value on screen with its own widths, which the view never saves
const shownSettings = computed(() =>
  isPhone.value
    ? { ...props.settings, widths: getPhoneColumnWidths(props.settings) }
    : props.settings,
)

function save(settings: GroupBySettings) {
  if (!isPhone.value) return emit('update:settings', settings)
  const next = { ...settings, widths: props.settings.widths }
  if (!next.widths) delete next.widths
  emit('update:settings', next)
}

const { getUserLabel } = usersStore()
const { getDealStatus, getLeadStatus } = statusesStore()

// lead and deal statuses carry a colour; show it the way the list does
function statusColor(column: GroupByColumn, value: unknown): string {
  if (column.key !== 'status' || !value) return ''
  if (props.doctype === 'CRM Deal') return getDealStatus(String(value))?.color
  if (props.doctype === 'CRM Lead') return getLeadStatus(String(value))?.color
  return ''
}

// get_breakdown, the API an agent calls too
const groups = useBreakdownData(
  () => props.doctype,
  () => props.settings,
  () => props.filters,
)

// frappe before frappe/frappe#49137 has no rowClick on GroupByTable: a cell marks its
// row's index, and a click on the table finds it
const tableHasRowClick =
  'onRowClick' in ((GroupByTable as { props?: object }).props ?? {})

function onClick(event: MouseEvent) {
  const row = (event.target as HTMLElement).closest('[data-slot=list-row]')
  const cell = row?.querySelector<HTMLElement>('[data-group-index]')
  const index = Number(cell?.dataset.groupIndex ?? -1)
  if (index >= 0) emit('rowClick', groups.rows.value[index])
}

const totalLabel = computed(() =>
  groups.totalCapped.value
    ? `${groups.totalCount.value}+`
    : String(groups.totalCount.value),
)

// as desk's report view: a currency read from another field shows only when grouped by it
function currencyOf(
  row: Record<string, unknown>,
  column: GroupByColumn,
  total?: boolean,
): string | null {
  if (!column.options) return window.sysdefaults?.currency || 'USD'
  if (total || !props.settings.fields.includes(column.options)) return null
  return row[column.options] ? String(row[column.options]) : null
}

// CRM knows user names and currencies; the shared table falls back to raw values
function cellText(
  row: Record<string, unknown>,
  column: GroupByColumn,
  value: string,
  total?: boolean,
): string {
  const raw = row[column.key]
  if (column.options === 'User' && raw) {
    return getUserLabel(String(raw)) || value
  }
  if (column.fieldtype === 'Currency' && typeof raw === 'number') {
    const currency = currencyOf(row, column, total)
    if (currency) return formatCurrency(raw, '', currency)
  }
  return value
}
</script>
