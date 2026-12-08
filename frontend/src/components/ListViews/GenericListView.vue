<template>
  <div
    class="generic-list relative flex min-h-0 flex-1 flex-col"
    :data-room="hasRoom || undefined"
    :data-row-actions-column="hasRowActions || undefined"
    :data-pinned-stuck="pinnedStuck || undefined"
    @contextmenu="openContextMenu"
    @pointerover="cursor.hover(rowNameAt($event.target))"
    @pointerleave="cursor.hover(null)"
    @focusin="cursor.focus(rowNameAt($event.target))"
    @focusout="cursor.focus(rowNameAt($event.relatedTarget))"
  >
    <GenericListSkeleton
      v-if="loading && !rows.length && !groups?.length"
      :columns="listColumns"
      gutter="1.25rem"
    />
    <GenericGroupedList
      v-else-if="groups"
      ref="table"
      v-model:selection="selection"
      v-model:sort="listSort"
      :groups="groups"
      :columns="listColumns"
      :rowLink="rowLink"
      :doctype="doctype"
      :canCreate="canCreate"
      gutter="1.25rem"
      @filter="(filter) => emit('applyFilter', filter)"
      @create="(values) => emit('create', values)"
      @column-resize="
        ({ fieldname, width }) => setColumnWidth(fieldname, width)
      "
      @column-reset="({ fieldname }) => setColumnWidth(fieldname, undefined)"
    >
      <template #cell="{ row, column }">
        <div class="contents" v-bind="cellAttrs(row, column)">
          <ScriptCell
            v-if="isScripted(column)"
            :column="column"
            :row="row"
            :override="overrideOf(column)"
            :rowActions="rowActions"
          />
          <GenericCell
            v-else
            :column="crmColumnOf(column)"
            :record="row"
            :options="cellOptions"
            @filter="(event) => applyFilter(event, column)"
            @like="(data) => emit('likeDoc', data)"
          />
        </div>
      </template>
    </GenericGroupedList>
    <List
      v-else
      ref="table"
      v-model:selection="selection"
      v-model:sort="listSort"
      :columns="tableColumns"
      :rows="rows"
      :loading="loading"
      :rowLink="rowLink"
      :stickyFirstColumn="Boolean(editing)"
      :saveCell="editing?.saveCell"
      :canEditCell="editing?.canEditCell"
      gutter="1.25rem"
      v-on="editing ? { cellMenu: openCellMenu } : {}"
      @column-resize="
        ({ fieldname, width }) => setColumnWidth(fieldname, width)
      "
      @column-reset="({ fieldname }) => setColumnWidth(fieldname, undefined)"
    >
      <template #cell="{ row, column }">
        <div class="contents" v-bind="cellAttrs(row, column)">
          <ScriptCell
            v-if="isScripted(column)"
            :column="column"
            :row="row"
            :override="overrideOf(column)"
            :rowActions="rowActions"
          />
          <GenericCell
            v-else
            :column="crmColumnOf(column)"
            :record="row"
            :options="cellOptions"
            @filter="(event) => applyFilter(event, column)"
            @like="(data) => emit('likeDoc', data)"
          />
        </div>
      </template>
      <!-- the header-cell slot is new in frappe's List (feat/ui-list-header-cell-slot);
           an older List leaves it out and shows the label -->
      <template #header-cell="{ column }">
        <span
          v-if="column.fieldname === '_liked_by'"
          role="button"
          class="flex w-8 cursor-pointer items-center justify-center"
          :aria-label="__('Liked by me')"
          :aria-pressed="likeFiltered"
          :title="__('Liked by me')"
          @click.stop.prevent="emit('toggleLikeFilter')"
        >
          <HeartIcon
            class="size-4"
            :class="
              likeFiltered ? 'fill-red-500 text-red-500' : 'text-ink-gray-8'
            "
          />
        </span>
        <template v-else>{{ column.label }}</template>
      </template>
      <template v-if="$slots.empty" #empty>
        <slot name="empty" />
      </template>
      <template v-if="showsFooter" #column-footer="{ column }">
        <ListCalculationCell
          :column="column"
          :field="getCalculationField(column.fieldname, cellOptions.meta)"
          :calculation="calculations[column.fieldname] || null"
          :value="calculationValues[column.fieldname]"
          :formatters="cellOptions.formatters"
          :canAdd="Boolean(editing)"
          @set="(key) => emit('setCalculation', column.fieldname, key)"
        />
      </template>
      <template v-if="editing" #header-suffix>
        <AddColumnButton
          :fields="cellOptions.meta?.fields"
          :synthetic="getSyntheticColumns()"
          :shown="columns.map((column) => column.key)"
          @add="(column) => emit('addColumn', column)"
        />
      </template>
    </List>
    <Transition
      enterActiveClass="transition duration-150 ease-out"
      enterFromClass="translate-y-2 opacity-0"
      leaveActiveClass="transition duration-100 ease-in"
      leaveToClass="translate-y-2 opacity-0"
    >
      <div
        v-if="selection.length && !contextMenu"
        class="absolute inset-x-0 bottom-4 z-20 mx-auto w-max max-w-[calc(100%-2rem)]"
      >
        <GenericBulkBar
          v-model:menuOpen="bulkMenuOpen"
          :count="selection.length"
          :layout="bulkLayout"
          @clear="selection = []"
        />
      </div>
    </Transition>
  </div>
  <GenericListFooter
    class="px-5"
    :pageSize="pageSize"
    :rowCount="rowCount"
    :totalCount="totalCount"
    :totalCapped="totalCapped"
    :hasCounts="!!list.data"
    @loadMore="emit('loadMore')"
    @pageSize="(size) => emit('pageSize', size)"
    @count="emit('count')"
  />
  <GenericRowContextMenu
    v-if="contextMenu"
    :at="contextMenu.at"
    :options="contextMenu.options"
    @close="contextMenu = null"
  />
  <ListBulkActions
    ref="bulkActions"
    :modelValue="list"
    :doctype="doctype"
    :options="bulkActionOptions"
    :scriptActions="scriptBulkActions"
    @export="emit('export', selection)"
  />
</template>

<script setup>
import GenericBulkBar from '@/components/ListViews/GenericBulkBar.vue'
import GenericCell from '@/components/ListViews/GenericCell.vue'
import GenericGroupedList from '@/components/ListViews/GenericGroupedList.vue'
import GenericListSkeleton from '@/components/ListViews/GenericListSkeleton.vue'
import GenericListFooter from '@/components/ListViews/GenericListFooter.vue'
import GenericRowContextMenu from '@/components/ListViews/GenericRowContextMenu.vue'
import AddColumnButton from '@/components/ListViews/AddColumnButton.vue'
import ListCalculationCell from '@/components/ListViews/ListCalculationCell.vue'
import ScriptCell from '@/components/ListViews/ScriptCell.vue'
import ListBulkActions from '@/components/ListBulkActions.vue'
import { useListCellMenu } from '@/composables/listCellMenu'
import { useVisitedRecords } from '@/composables/useVisitedRecords'
import { copyToClipboard } from '@/utils'
import { layoutBulkActions } from '@/utils/bulkLayout'
import { getDoctypeRoute } from '@/utils/doctypeRoutes'
import { canFilterBy, getEditableColumns } from '@/utils/editableCells'
import { getBulkActionOptions, getListColumns } from '@/utils/genericList'
import { getSyntheticColumns } from '@/utils/genericListView'
import { getCalculationField, getHeaderMenu } from '@/utils/listCalculations'
import {
  createRowCursor,
  extendSelection,
  getListKeyAction,
  getNextAnchor,
  isOverlayOpen,
  rowNameAt,
  toggleName,
} from '@/utils/genericListKeys'
import {
  ROW_ACTIONS_FIELD,
  addRowActionsColumn,
  getColumnOverride,
  getRowActionOptions,
} from '@/utils/pageExtensions'
import {
  getRowContextMenu,
  isSelectionMenu,
  keepsBrowserMenu,
} from '@/utils/rowContextMenu'
import { List } from '@framework/ui/experimental/List'
import { useEventListener, useResizeObserver } from '@vueuse/core'
import { computed, ref, shallowRef, watch } from 'vue'
import { useRouter } from 'vue-router'

// a row's first cell: dark and medium until the user opens it, then gray, as CRM's lists did
const UNSEEN_CLASS = '[&_.text-base]:font-medium [&_.text-base]:text-ink-gray-9'
const SEEN_CLASS = '[&_.text-base]:text-ink-gray-6'

// The table is @framework/ui's List, as desk v2 draws its lists; CRM keeps the
// cells and bulk actions. A Group by view draws its groups.
const props = defineProps({
  doctype: { type: String, required: true },
  rows: { type: Array, default: () => [] },
  // [{label, group, rows}] for a Group by view
  groups: { type: Array, default: null },
  // CRM's columns: {key, label, type, options, width}
  columns: { type: Array, default: () => [] },
  cellOptions: { type: Object, default: () => ({}) },
  loading: { type: Boolean, default: false },
  pageSize: { type: Number, default: 20 },
  rowCount: { type: Number, default: 0 },
  totalCount: { type: Number, default: 0 },
  // the total is a floor; the footer offers the exact count
  totalCapped: { type: Boolean, default: false },
  // the page's save bar floats over the last rows
  saveBarOpen: { type: Boolean, default: false },
  // the list's data and reload, as ListBulkActions reads them
  list: { type: Object, required: true },
  // a list script's columns ({fieldname, format, component}), rowActions and bulkActions
  scriptColumns: { type: Array, default: () => [] },
  rowActions: { type: Array, default: () => [] },
  scriptBulkActions: { type: Array, default: () => [] },
  // a Group by group offers New, which opens the page's create with the group's value
  canCreate: { type: Boolean, default: false },
  // the Like header's heart is on: the list shows only what the user liked
  likeFiltered: { type: Boolean, default: false },
  // inline editing, when the view has it on: {saveCell, canEditCell} (useListCellSave)
  editing: { type: Object, default: null },
  // the footer row shows: while editing, or when the view has calculations
  showsFooter: { type: Boolean, default: false },
  // the view's footer calculations, {fieldname: key}, and their values
  calculations: { type: Object, default: () => ({}) },
  calculationValues: { type: Object, default: () => ({}) },
})

const emit = defineEmits([
  'loadMore',
  'pageSize',
  'columnResize',
  'applyFilter',
  'likeDoc',
  'selectionsChanged',
  'export',
  'count',
  'create',
  'toggleLikeFilter',
  'setCalculation',
  'addColumn',
])

const sort = defineModel('sort', { type: Array, default: () => [] })
// the row actions column has a header like any other, but no field to sort by
const listSort = computed({
  get: () => sort.value,
  set: (value) =>
    (sort.value = value.filter((s) => s.fieldname !== ROW_ACTIONS_FIELD)),
})

const router = useRouter()
const { isVisited } = useVisitedRecords(props.doctype)

const table = ref(null)
const bulkActions = ref(null)
const selection = ref([])
const bulkMenuOpen = ref(false)
// the right-clicked row: {name, at, options} while its menu is open
const contextMenu = shallowRef(null)

// one object per permissions answer: the bulk actions read it, so a new
// object on every render would re-render this list forever
const bulkActionOptions = computed(() =>
  getBulkActionOptions(props.list.data?.permissions),
)

const listColumns = computed(() =>
  addRowActionsColumn(getListColumns(props.columns), props.rowActions),
)
// an editable list's columns know their field; the editor replaces a list
// script's own cell while it edits
const tableColumns = computed(() =>
  props.editing
    ? getEditableColumns(listColumns.value, props.cellOptions.meta)
    : listColumns.value,
)
const hasRowActions = computed(() =>
  listColumns.value.some((c) => c.fieldname === ROW_ACTIONS_FIELD),
)
// the floating bars cover the last rows, so the table leaves room under them
const hasRoom = computed(() => selection.value.length > 0 || props.saveBarOpen)

const shownRows = computed(() =>
  props.groups ? props.groups.flatMap((group) => group.rows) : props.rows,
)
const rowNames = computed(() => shownRows.value.map((row) => row.name))
const selected = computed(() => new Set(selection.value))

const bulkLayout = computed(() =>
  layoutBulkActions(
    bulkActions.value?.bulkActions(selected.value, clearSelection),
  ),
)

function overrideOf(column) {
  return getColumnOverride(props.scriptColumns, column.fieldname)
}

function isScripted(column) {
  return column.fieldname === ROW_ACTIONS_FIELD || Boolean(overrideOf(column))
}

// The first cell marks its row for the keys, the right-click and the tint;
// the row actions cell is pinned by its mark (see the style).
function cellAttrs(row, column) {
  if (column.fieldname === ROW_ACTIONS_FIELD) return { 'data-row-actions': '' }
  if (column.fieldname !== listColumns.value[0]?.fieldname) return {}
  const tinted =
    selected.value.has(row.name) || contextMenu.value?.name === row.name
  return {
    'data-row-name': row.name,
    'data-row-tint': tinted ? '' : undefined,
    class: getSeenClass(row),
  }
}

// a doctype that does not track seen sends no `_seen`
function getSeenClass(row) {
  if (!('_seen' in row)) return undefined
  return isVisited(row._seen) ? SEEN_CLASS : UNSEEN_CLASS
}

function clearSelection() {
  selection.value = []
}

let anchor = null
watch(selection, (value, previous) => {
  anchor = getNextAnchor(previous || [], value, anchor)
  emit('selectionsChanged', new Set(value))
})

const cursor = createRowCursor()

const KEY_ACTIONS = {
  toggle: (name) => (selection.value = toggleName(selection.value, name)),
  extend: (name) => {
    selection.value = extendSelection(
      selection.value,
      rowNames.value,
      anchor,
      name,
    )
    anchor = name
  },
  menu: () => (bulkMenuOpen.value = bulkLayout.value.menu.length > 0),
  clear: clearSelection,
}

useEventListener(window, 'keydown', (event) => {
  // a key the editable List took, such as one typed into a cell
  if (event.defaultPrevented) return
  const name = rowNames.value.includes(cursor.current) ? cursor.current : null
  const action = getListKeyAction(event, {
    hasCursor: Boolean(name),
    hasSelection: selection.value.length > 0,
    overlayOpen: isOverlayOpen(),
  })
  if (!action) return
  event.preventDefault()
  KEY_ACTIONS[action](name)
})

function openContextMenu(event) {
  if (openHeaderMenu(event)) return
  const name = rowNameAt(event.target)
  // an editable list's cell opened its own menu (openCellMenu)
  if (!name || event.defaultPrevented || keepsBrowserMenu(event)) return
  event.preventDefault()
  contextMenu.value = {
    name,
    at: menuPoint(event),
    options: contextMenuOptions(name),
  }
}

// A right-click on a column header offers its calculation, so a list that
// does not edit can still set one; a column with none keeps the browser's menu.
function openHeaderMenu(event) {
  const header = event.target.closest?.('[data-slot="list-header"]')
  if (!header || keepsBrowserMenu(event)) return false
  const cell = [...header.children].find((child) =>
    child.contains(event.target),
  )
  // the header's first lane is the checkbox; the columns follow in order
  const column = listColumns.value[[...header.children].indexOf(cell) - 1]
  const field =
    column && getCalculationField(column.fieldname, props.cellOptions.meta)
  if (!field) return false
  event.preventDefault()
  contextMenu.value = {
    name: null,
    at: menuPoint(event),
    options: getHeaderMenu({
      fieldtype: field.fieldtype,
      calculation: props.calculations[column.fieldname] || null,
      set: (key) => emit('setCalculation', column.fieldname, key),
    }),
  }
  return true
}

// an editable list's cell: the List selected it and kept the browser's menu away
function openCellMenu({ row, column, event }) {
  const element = event.target.closest('[data-list-cell]')
  contextMenu.value = {
    name: row.name,
    at: menuPoint(event),
    options: contextMenuOptions(row.name, { row, column, element }),
  }
}

// the context menu key fires with no pointer position: open at the row
function menuPoint(event) {
  if (event.clientX || event.clientY) {
    return { x: event.clientX, y: event.clientY }
  }
  const anchor = event.target.closest('[data-slot="list-row"]') || event.target
  const rect = anchor.getBoundingClientRect()
  return { x: rect.left, y: rect.bottom }
}

function contextMenuOptions(name, cell = null) {
  const onSelection = isSelectionMenu(name, selection.value)
  const names = onSelection ? selection.value : [name]
  const unselect = onSelection
    ? clearSelection
    : () => (selection.value = selection.value.filter((n) => n !== name))
  const row = shownRows.value.find((r) => r.name === name) ?? { name }
  const href = router.resolve(rowLink(row)).href
  return getRowContextMenu({
    selectionCount: onSelection ? names.length : 0,
    cellOptions: cell
      ? cellMenu.getOptions(cell, onSelection ? names : [])
      : [],
    rowOptions: getRowActionOptions(props.rowActions, row),
    bulk: layoutBulkActions(
      bulkActions.value?.bulkActions(new Set(names), unselect),
    ),
    open: () => router.push(href),
    openInNewTab: () => window.open(href, '_blank', 'noopener'),
    copyLink: () => copyToClipboard(new URL(href, window.location.origin).href),
  })
}

// The pinned row actions cell shows its divider only while columns pass under it.
const pinnedStuck = ref(false)
const pinnedViewport = computed(() =>
  hasRowActions.value ? table.value?.viewportElement : null,
)

function measurePinned() {
  const viewport = pinnedViewport.value
  pinnedStuck.value =
    Boolean(viewport) &&
    viewport.scrollLeft + viewport.clientWidth < viewport.scrollWidth - 1
}

useEventListener(pinnedViewport, 'scroll', measurePinned, { passive: true })
useResizeObserver(
  () => [pinnedViewport.value, pinnedViewport.value?.firstElementChild],
  measurePinned,
)

function rowLink(row) {
  return getDoctypeRoute(props.doctype, row.name)
}

function crmColumnOf(column) {
  return props.columns.find((c) => c.key === column.fieldname) || {}
}

const cellMenu = useListCellMenu({
  getCrmColumn: crmColumnOf,
  getCellDisplay: () => props.cellOptions,
  canEditCell: (row, column) => props.editing?.canEditCell(row, column),
  isCellRequired: (row, column) => props.editing?.isCellRequired(row, column),
  canBulkEdit: () => !bulkActionOptions.value.hideEdit,
  bulk: {
    edit: (names, fieldname) =>
      bulkActions.value?.editValues(new Set(names), clearSelection, fieldname),
    clear: (names, fieldname) =>
      bulkActions.value?.clearValues(new Set(names), clearSelection, fieldname),
  },
  filter: (filter) => emit('applyFilter', filter),
})

// the first column opens the record; a click elsewhere filters by its value.
// An editable list's click selects the cell; its menu filters.
function applyFilter({ event, value }, column) {
  const crmColumn = crmColumnOf(column)
  if (props.editing || listColumns.value.indexOf(column) === 0) return
  if (!canFilterBy(crmColumn)) return
  event.stopPropagation()
  event.preventDefault()
  emit('applyFilter', { fieldname: crmColumn.key, value })
}

// a resize, or a reset back to auto width, is saved with the view's columns
function setColumnWidth(fieldname, width) {
  emit('columnResize', { fieldname, width })
}

defineExpose({
  customListActions: computed(() => bulkActions.value?.customListActions),
  // the palette's "N selected" group: the bulk bar's actions, { key, label, onClick }
  selectionCount: computed(() => selection.value.length),
  selectionActions: computed(() =>
    selection.value.length
      ? bulkActions.value?.bulkActions(selected.value, clearSelection) || []
      : [],
  ),
  get viewportElement() {
    return table.value?.viewportElement ?? null
  },
})
</script>

<style scoped>
.generic-list[data-room] :deep([data-slot='list']) {
  padding-bottom: 4.5rem;
}

.generic-list :deep([data-slot='list-row']:has([data-row-tint])) {
  background-color: var(--surface-gray-2);
}

/* The row actions cell stays at the row's right edge, on the row's own background. */
.generic-list :deep([data-slot='list-cell']:has(> [data-row-actions])),
.generic-list[data-row-actions-column]
  :deep([data-slot='list-header'] > :nth-last-child(2)) {
  position: sticky;
  right: 0;
  z-index: 1;
  background-color: var(--surface-base);
}

.generic-list
  :deep(
    [data-slot='list-row']:hover
      > [data-slot='list-cell']:has(> [data-row-actions])
  ) {
  background-color: var(--surface-gray-1);
}

.generic-list
  :deep(
    [data-slot='list-row']:has([data-row-tint])
      > [data-slot='list-cell']:has(> [data-row-actions])
  ) {
  background-color: var(--surface-gray-2);
}

.generic-list[data-pinned-stuck]
  :deep([data-slot='list-cell']:has(> [data-row-actions])),
.generic-list[data-pinned-stuck]
  :deep([data-slot='list-header'] > :nth-last-child(2)) {
  box-shadow: inset 1px 0 0 var(--outline-gray-2);
}
</style>
