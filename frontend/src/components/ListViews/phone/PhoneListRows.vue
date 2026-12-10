<!-- The list at phone width: stacked rows, under group headers on a Group by view. A long-press on a row turns Select on with it picked; on a group title it opens the group's menu. -->
<template>
  <div ref="list" class="flex flex-col">
    <template v-for="(group, index) in shownGroups" :key="group.group">
      <button
        v-if="groups"
        type="button"
        class="sticky top-0 z-10 flex h-9 w-full items-center gap-2 border-b border-outline-gray-1 bg-surface-gray-1 px-4 text-start"
        :aria-expanded="!isClosed(group)"
        :data-group-index="index"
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
            :data-row-name="row.name"
            @click="toggle(row.name)"
          >
            <PhoneListRow
              v-bind="rowProps(row)"
              :selected="selection.includes(row.name)"
            />
          </button>
          <div
            v-else
            class="flex items-center hover:bg-surface-gray-1"
            :data-row-name="row.name"
          >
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
                @pointerdown.stop
              />
            </DropdownSheet>
            <!-- keeps the badges in line with the rows that have a ⋯ -->
            <span v-else-if="rowActions.length" class="me-2 w-7 shrink-0" />
          </div>
        </template>
      </div>
    </template>
    <DropdownSheet
      v-model:open="groupMenuOpen"
      :options="groupMenu"
      :title="groupTitle(menuGroup)"
    />
  </div>
</template>

<script setup>
import DropdownSheet from '@/components/DropdownSheet.vue'
import PhoneListRow from '@/components/ListViews/phone/PhoneListRow.vue'
import { useLongPress } from '@/composables/useLongPress'
import { useRecordRoute } from '@/composables/listRecordRoute'
import { seedRecordBody } from '@/data/recordBodyData'
import {
  getPhoneRowActions,
  getPhoneRowParts,
  getPhoneTitle,
} from '@/utils/genericListPhone'
import { getGroupFilter, getGroupMenu } from '@/utils/groupMenu'
import { toggleName } from '@/utils/genericListKeys'
import { pickGroup, pickOnLongPress } from '@/utils/phoneSelection'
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
  // a group's menu offers New, which emits `create` with the group's value
  canCreate: { type: Boolean, default: false },
  // a list script's columns ({fieldname, format, component}), rowActions
  // and (row) => title
  scriptColumns: { type: Array, default: () => [] },
  rowActions: { type: Array, default: () => [] },
  rowTitle: { type: Function, default: null },
})

// `filter` keeps or hides a group's value ({ fieldname, value }); `create` opens a new record in a group
const emit = defineEmits(['filter', 'create'])
const getRecordRoute = useRecordRoute()

const selection = defineModel('selection', { type: Array, default: () => [] })
// Select mode: rows pick instead of opening
const selecting = defineModel('selecting', { type: Boolean, default: false })

const parts = computed(() =>
  getPhoneRowParts(props.columns, props.cellOptions.meta),
)
const shownGroups = computed(
  () => props.groups || [{ group: '', rows: props.rows }],
)
const closed = ref([])
// each row's actions, worked out once per rows or actions change
const allRows = computed(() =>
  props.groups ? props.groups.flatMap((g) => g.rows) : props.rows,
)
const rowOptions = computed(() => {
  if (!props.rowActions.length) return {}
  return Object.fromEntries(
    allRows.value.map((row) => [
      row.name,
      getPhoneRowActions(props.rowActions, row),
    ]),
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
  selection.value = toggleName(selection.value, name)
}

const list = ref(null)
// a row's ⋯ keeps its pointerdown, so a press there is no long-press
useLongPress(list, (event) => {
  const row = event.target.closest('[data-row-name]')
  if (row) return pick(pickOnLongPress(picks(), nameOf(row)))
  const title = event.target.closest('[data-group-index]')
  if (!title) return
  menuGroup.value = shownGroups.value[title.dataset.groupIndex]
  groupMenuOpen.value = true
})

// the page holds text; a numbered doctype's rows hold numbers
function nameOf(element) {
  const text = element.dataset.rowName
  return allRows.value.find((row) => String(row.name) === text)?.name ?? text
}

function picks() {
  return { selecting: selecting.value, selection: selection.value }
}

function pick(next) {
  selection.value = next.selection
  selecting.value = next.selecting
}

const menuGroup = ref(null)
const groupMenuOpen = ref(false)
const groupMenu = computed(() =>
  menuGroup.value ? getMenu(menuGroup.value) : [],
)

function groupTitle(group) {
  if (!group) return ''
  return group.group === ' ' ? __('Empty') : group.group
}

// the computer's group menu (⋯ and right-click there), as a sheet
function getMenu(group) {
  const names = group.rows.map((row) => row.name)
  return getGroupMenu({
    group,
    selected: names.filter((name) => selection.value.includes(name)).length,
    collapsed: isClosed(group),
    doctype: props.doctype,
    canCreate: props.canCreate,
    actions: {
      toggleSelection: () => pick(pickGroup(picks(), names)),
      create: () => emit('create', { [group.fieldname]: group.value }),
      filter: (keep) =>
        emit('filter', {
          fieldname: group.fieldname,
          value: getGroupFilter(group.value, keep),
        }),
      toggleCollapse: () => toggleGroup(group),
      collapseOthers: () =>
        (closed.value = shownGroups.value
          .map((other) => other.group)
          .filter((name) => name !== group.group)),
      expandAll: () => (closed.value = []),
    },
  })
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
