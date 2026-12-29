<!-- The list at phone width: stacked rows, under group headers on a Group by view. -->
<template>
  <div class="flex flex-col">
    <template v-for="group in shownGroups" :key="group.group">
      <button
        v-if="groups"
        type="button"
        class="sticky top-0 z-10 flex h-9 w-full items-center gap-2 border-b border-outline-gray-1 bg-surface-gray-1 px-4 text-start"
        :aria-expanded="!isClosed(group)"
        @click="toggleGroup(group)"
      >
        <span
          class="lucide-chevron-right size-4 text-ink-gray-5 transition-transform"
          :class="{ 'rotate-90': !isClosed(group) }"
          aria-hidden="true"
        />
        <span class="text-sm text-ink-gray-5">{{ __(group.label) }}</span>
        <span
          class="truncate text-base-medium"
          :class="group.group === ' ' ? 'text-ink-gray-4' : 'text-ink-gray-8'"
        >
          {{ group.group === ' ' ? __('Empty') : group.group }}
        </span>
        <span class="ms-auto text-sm tabular-nums text-ink-gray-5">
          {{ group.rows.length }}
        </span>
      </button>
      <div
        v-show="!isClosed(group)"
        class="flex flex-col divide-y divide-outline-gray-1"
      >
        <template v-for="row in group.rows" :key="row.name">
          <button
            v-if="selecting"
            type="button"
            class="flex min-h-15 w-full items-center gap-3 px-4 py-2.5 text-start hover:bg-surface-gray-1 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-outline-gray-3"
            :aria-pressed="selection.includes(row.name)"
            @click="toggle(row.name)"
          >
            <PhoneListRow
              v-bind="rowProps(row)"
              :selected="selection.includes(row.name)"
            />
          </button>
          <div v-else class="flex items-center hover:bg-surface-gray-1">
            <RouterLink
              :to="getRecordRoute(doctype, row.name)"
              class="flex min-h-15 min-w-0 flex-1 items-center gap-3 px-4 py-2.5 text-start focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-outline-gray-3"
              :class="{ 'pe-1': rowActions.length }"
              @click="seedRecordBody(doctype, row)"
            >
              <PhoneListRow v-bind="rowProps(row)" />
            </RouterLink>
            <DropdownSheet
              v-if="actionsOf(row).length"
              :options="actionsOf(row)"
              :title="getPhoneTitle(row, parts, scriptColumns, rowTitle)"
            >
              <Button
                class="me-2 shrink-0"
                variant="ghost"
                icon="lucide-ellipsis"
                :aria-label="__('Row actions')"
              />
            </DropdownSheet>
            <!-- keeps the badges in line with the rows that have a ⋯ -->
            <span v-else-if="rowActions.length" class="me-2 w-7 shrink-0" />
          </div>
        </template>
      </div>
    </template>
  </div>
</template>

<script setup>
import DropdownSheet from '@/components/DropdownSheet.vue'
import PhoneListRow from '@/components/ListViews/phone/PhoneListRow.vue'
import { useRecordRoute } from '@/composables/listRecordRoute'
import { seedRecordBody } from '@/data/recordBodyData'
import {
  getPhoneRowActions,
  getPhoneRowParts,
  getPhoneTitle,
} from '@/utils/genericListPhone'
import { computed, ref } from 'vue'

const props = defineProps({
  doctype: { type: String, required: true },
  rows: { type: Array, default: () => [] },
  // [{label, group, rows}] for a Group by view
  groups: { type: Array, default: null },
  // CRM's columns: {key, label, type, options}
  columns: { type: Array, default: () => [] },
  // linkTitles, meta and formatters, as getCell takes them
  cellOptions: { type: Object, default: () => ({}) },
  // the field the groups split by; its badge would repeat the header
  groupByField: { type: String, default: '' },
  selecting: { type: Boolean, default: false },
  // a list script's columns ({fieldname, format, component}), rowActions
  // and (row) => title
  scriptColumns: { type: Array, default: () => [] },
  rowActions: { type: Array, default: () => [] },
  rowTitle: { type: Function, default: null },
})

const getRecordRoute = useRecordRoute()

const selection = defineModel('selection', { type: Array, default: () => [] })

const parts = computed(() =>
  getPhoneRowParts(props.columns, props.cellOptions.meta),
)
const shownGroups = computed(
  () => props.groups || [{ group: '', rows: props.rows }],
)
const closed = ref([])
// each row's actions, worked out once per rows or actions change
const rowOptions = computed(() => {
  if (!props.rowActions.length) return {}
  const rows = props.groups ? props.groups.flatMap((g) => g.rows) : props.rows
  return Object.fromEntries(
    rows.map((row) => [row.name, getPhoneRowActions(props.rowActions, row)]),
  )
})

function actionsOf(row) {
  return rowOptions.value[row.name] || []
}

function rowProps(row) {
  return {
    row,
    parts: parts.value,
    cellOptions: props.cellOptions,
    groupByField: props.groupByField,
    scriptColumns: props.scriptColumns,
    rowTitle: props.rowTitle,
  }
}

function toggle(name) {
  selection.value = selection.value.includes(name)
    ? selection.value.filter((selected) => selected !== name)
    : [...selection.value, name]
}

function isClosed(group) {
  return closed.value.includes(group.group)
}

function toggleGroup(group) {
  closed.value = isClosed(group)
    ? closed.value.filter((name) => name !== group.group)
    : [...closed.value, group.group]
}
</script>
