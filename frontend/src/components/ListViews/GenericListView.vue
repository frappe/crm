<template>
  <div
    ref="root"
    class="generic-list relative flex min-h-0 flex-1 flex-col"
    :data-room="hasRoom || undefined"
    :data-row-actions-column="hasRowActions || undefined"
    :data-pinned-stuck="pinnedStuck || undefined"
    @contextmenu="openContextMenu"
    @pointerover="cursor.hover(rowNameAt($event.target))"
    @pointerleave="cursor.hover(null)"
    @focusin="cursor.focus(rowNameAt($event.target))"
    @focusout="cursor.focus(rowNameAt($event.relatedTarget))"
    @click.capture="seedOpenedRow($event)"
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
      v-model:sort="sort"
      v-model:keyboardRow="keyboardRow"
      :groups="groups"
      :columns="listColumns"
      :rowLink="rowLink"
      :doctype="doctype"
      :canCreate="canCreate"
      gutter="1.25rem"
      v-bind="columnMenu ?? {}"
      @filter="(filter) => emit('applyFilter', filter)"
      @create="(values) => emit('create', values)"
      @column-resize="
        ({ fieldname, width }) => setColumnWidth(fieldname, width)
      "
      @column-reset="({ fieldname }) => emit('columnReset', { fieldname })"
    >
      <template #cell="{ row, column }">
        <div
          v-if="column.fieldname !== FILLER_FIELD"
          class="contents"
          v-bind="cellAttrs(row, column)"
        >
          <ScriptCell
            v-if="isScripted(column)"
            :column="column"
            :row="row"
            :override="overrideOf(column)"
            :rowActions="rowActions"
            :actionField="actionFieldOf(column, row)"
            :doctype="doctype"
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
      v-model:sort="sort"
      :columns="listColumns"
      :rows="rows"
      :loading="loading"
      :rowLink="rowLink"
      gutter="1.25rem"
      v-bind="{ ...listColumnMenu, ...keyboardRowModel }"
      @column-resize="
        ({ fieldname, width }) => setColumnWidth(fieldname, width)
      "
      @column-reset="({ fieldname }) => emit('columnReset', { fieldname })"
    >
      <template #cell="{ row, column }">
        <div
          v-if="column.fieldname !== FILLER_FIELD"
          class="contents"
          v-bind="cellAttrs(row, column)"
        >
          <ScriptCell
            v-if="isScripted(column)"
            :column="column"
            :row="row"
            :override="overrideOf(column)"
            :rowActions="rowActions"
            :actionField="actionFieldOf(column, row)"
            :doctype="doctype"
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
      <!-- a blank for the List's own "No records" -->
      <template v-if="$slots.empty" #empty><span /></template>
    </List>
    <!-- over the table, below its header: inside, it would centre on the
         columns' full width, not on what the page shows -->
    <div
      v-if="$slots.empty"
      class="absolute inset-x-0 bottom-0 top-8 m-auto size-max max-w-full"
    >
      <slot name="empty" />
    </div>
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
import ScriptCell from '@/components/ListViews/ScriptCell.vue'
import ListBulkActions from '@/components/ListBulkActions.vue'
import { useLongPress } from '@/composables/useLongPress'
import { useVisitedRecords } from '@/composables/useVisitedRecords'
import { copyToClipboard } from '@/utils'
import { layoutBulkActions } from '@/utils/bulkLayout'
import { getSupportedBindings } from '@/utils/columnMenu'
import { useRecordRoute } from '@/composables/listRecordRoute'
import { seedRecordBody } from '@/data/recordBodyData'
import { getStandardRecordOpener } from '@/pageFiles/standardPage'
import {
  getBulkActionOptions,
  getColumnField,
  getContactKind,
  getListColumns,
} from '@/utils/genericList'
import {
  createRowCursor,
  extendSelection,
  getNextAnchor,
  hasKeyboardRow,
  isControlTarget,
  keyboardRowSupported,
  rememberKeyboardOpen,
  rowNameAt,
  takeKeyboardOpen,
  toggleName,
} from '@/utils/genericListKeys'
import {
  FILLER_FIELD,
  ROW_ACTIONS_FIELD,
  addRowActionsColumn,
  getCellActionField,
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
import { useShortcut } from '@/composables/useKeyboardShortcuts'
import { useListSelectionKeys } from '@/composables/listSelectionKeys'
import { isPhone } from '@/composables/phone'
import { singleKeysOn } from '@/composables/singleKeys'
import { SHORTCUTS } from '@/utils/shortcuts'
import { computed, ref, shallowRef, watch } from 'vue'
import { useRouter } from 'vue-router'

const NOT_FILTERED_TYPES = ['Datetime', 'Time']
// JSON lists: their raw value as a filter would match only that exact list
// (an assignee's cell filters by the person clicked)
const NOT_FILTERED_KEYS = ['_user_tags', '_comments', '_liked_by']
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
  // false: no bulk Edit or Assign To (a list script's bulkEdit)
  bulkEdit: { type: Boolean, default: true },
  // a Group by group offers New, which opens the page's create with the group's value
  canCreate: { type: Boolean, default: false },
  // the Like header's heart is on: the list shows only what the user liked
  likeFiltered: { type: Boolean, default: false },
  // the header's right-click menu: its props and on<Event> listeners (useListColumnMenu)
  columnMenu: { type: Object, default: null },
})

const emit = defineEmits([
  'loadMore',
  'pageSize',
  'columnResize',
  'columnReset',
  'applyFilter',
  'likeDoc',
  'selectionsChanged',
  'export',
  'count',
  'create',
  'toggleLikeFilter',
])

const sort = defineModel('sort', { type: Array, default: () => [] })

const router = useRouter()
const getRecordRoute = useRecordRoute()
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
  getBulkActionOptions(props.list.data?.permissions, props.bulkEdit),
)

// the ⋯ column shows only while a shown row has an action
const hasRowActions = computed(() =>
  shownRows.value.some(
    (row) => getRowActionOptions(props.rowActions, row).length,
  ),
)
const listColumns = computed(() =>
  addRowActionsColumn(
    getListColumns(props.columns),
    hasRowActions.value ? props.rowActions : [],
  ),
)
// frappe without frappe#49238 has no header menu: its List gets none of these
const listColumnMenu = computed(() =>
  getSupportedBindings(List, props.columnMenu),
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

// a scripted Phone or Email cell keeps its button unless the script hides it
function actionFieldOf(column, row) {
  const override = overrideOf(column)
  if (!override) return null
  const field = getColumnField(crmColumnOf(column), props.cellOptions.meta)
  return getContactKind(field) ? getCellActionField(override, row, field) : null
}

function isScripted(column) {
  return column.fieldname === ROW_ACTIONS_FIELD || Boolean(overrideOf(column))
}

// The first cell marks its row for the keys, the right-click and the tint;
// the row actions cell is pinned by its mark (see the style).
function cellAttrs(row, column) {
  if (column.fieldname === ROW_ACTIONS_FIELD) return { 'data-row-actions': '' }
  if (column !== listColumns.value[0]) return {}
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

// frappe/frappe#49339: an older List has no keyboard row, so J, K
// and ↵ pass through and the shortcuts list leaves them out
keyboardRowSupported.value = hasKeyboardRow(List)

// the row J and K move and ↵ opens, drawn by the List (or the Group by view)
const keyboardRow = ref(null)
const keyboardRowModel = computed(() =>
  getSupportedBindings(List, {
    keyboardRow: keyboardRow.value,
    'onUpdate:keyboardRow': (name) => (keyboardRow.value = name),
  }),
)
watch(keyboardRow, (name) => cursor.keyboard(name))
useKeyboardRowKeys()

const cursorRow = () =>
  rowNames.value.includes(cursor.current) ? cursor.current : null
useShortcut({
  shortcut: SHORTCUTS.selectRow,
  enabled: cursorRow,
  action: () => (selection.value = toggleName(selection.value, cursorRow())),
})
useShortcut({
  shortcut: SHORTCUTS.selectRange,
  enabled: cursorRow,
  action: () => {
    const name = cursorRow()
    selection.value = extendSelection(
      selection.value,
      rowNames.value,
      anchor,
      name,
    )
    anchor = name
  },
})
// the selection's More comes ahead of the page's own ⋯
useListSelectionKeys({
  selection,
  rowNames: () => rowNames.value,
  getActions: () =>
    bulkActions.value?.bulkActions(selected.value, clearSelection),
  hasMenu: () => bulkLayout.value.menu.length > 0,
  openMenu: () => (bulkMenuOpen.value = true),
})

// On a touch screen a long-press on a row ticks it, as a phone's Select does,
// and the right-click menu stays for a mouse. Only the rows listen: the header
// keeps its own touch menu. A Group by view's rows listen in GenericGroupedList.
const root = ref(null)
useLongPress(
  () => {
    if (props.groups || !shownRows.value.length) return null
    return root.value?.querySelector('[data-slot="list-row"]')?.parentElement
  },
  (event) => toggleRow(rowNameAt(event.target)),
)

function toggleRow(name) {
  const row = name && findRow(name)
  if (row) selection.value = toggleName(selection.value, row.name)
}

// a long-press blocks the browser's menu (useLongPress); it ticks instead
function openContextMenu(event) {
  const name = rowNameAt(event.target)
  if (!name || event.defaultPrevented || keepsBrowserMenu(event)) return
  event.preventDefault()
  contextMenu.value = {
    name,
    at: menuPoint(event),
    options: contextMenuOptions(name),
  }
}

// the context menu key fires with no pointer position: open at the row
function menuPoint(event) {
  if (event.clientX || event.clientY) {
    return { x: event.clientX, y: event.clientY }
  }
  const rect = event.target
    .closest('[data-slot="list-row"]')
    .getBoundingClientRect()
  return { x: rect.left, y: rect.bottom }
}

function contextMenuOptions(name) {
  const onSelection = isSelectionMenu(name, selection.value)
  const names = onSelection ? selection.value : [name]
  const unselect = onSelection
    ? clearSelection
    : () => (selection.value = selection.value.filter((n) => n !== name))
  const row = findRow(name) ?? { name }
  // href has the router's base (/crm), so Open pushes the route, not the href
  const route = rowLink(row)
  const href = router.resolve(route).href
  return getRowContextMenu({
    selectionCount: onSelection ? names.length : 0,
    rowOptions: getRowActionOptions(props.rowActions, row),
    bulk: layoutBulkActions(
      bulkActions.value?.bulkActions(new Set(names), unselect),
    ),
    open: () => {
      seedRecordBody(props.doctype, row)
      router.push(route)
    },
    openInNewTab: () => window.open(href, '_blank', 'noopener'),
    openStandard: getStandardRecordOpener(router, props.doctype, route),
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

// frappe-ui's Dropdown opens on pointerdown and stops the press's click on
// window before it reaches the trigger, so the row link under ⋯ would still
// open the record: on window too, a click on a menu trigger never follows the row
useEventListener(window, 'click', keepMenuClickOffRow, { capture: true })

function keepMenuClickOffRow(event) {
  const trigger = event.target.closest?.('[aria-haspopup="menu"]')
  if (trigger && root.value?.contains(trigger)) event.preventDefault()
}

// a record opened from its row shows the row's part of its body at once
function seedOpenedRow(event) {
  const name = rowNameAt(event.target)
  const row = name && findRow(name)
  if (row) seedRecordBody(props.doctype, row)
}

// a row's name from the page is text; a numbered doctype's rows hold numbers
function findRow(name) {
  return shownRows.value.find((row) => String(row.name) === name)
}

function rowLink(row) {
  return getRecordRoute(props.doctype, row.name)
}

function crmColumnOf(column) {
  return props.columns.find((c) => c.key === column.fieldname) || {}
}

// the first column opens the record; a click elsewhere filters by its value
function applyFilter({ event, value }, column) {
  const crmColumn = crmColumnOf(column)
  if (listColumns.value.indexOf(column) === 0) return
  if (NOT_FILTERED_TYPES.includes(crmColumn.type)) return
  if (NOT_FILTERED_KEYS.includes(crmColumn.key)) return
  event.stopPropagation()
  event.preventDefault()
  emit('applyFilter', { fieldname: crmColumn.key, value })
}

// a resize is saved with the view's columns; a reset (double-click) is the page's
function setColumnWidth(fieldname, width) {
  emit('columnResize', { fieldname, width })
}

// J, K (or ↓, ↑) move the keyboard row, ↵ opens it, ⌘↵ in a new tab, Esc
// clears it (after the selection). Off with single-key shortcuts, so the
// arrows scroll as usual then.
function useKeyboardRowKeys() {
  const isOn = () =>
    keyboardRowSupported.value &&
    singleKeysOn.value &&
    !isPhone.value &&
    shownRows.value.length > 0
  const hasRow = () => isOn() && keyboardRow.value != null
  const move = (delta) => {
    // Enter now opens the row, not the button or checkbox last clicked
    if (isControlTarget(document.activeElement)) document.activeElement.blur()
    table.value?.moveKeyboardRow(delta)
  }
  useShortcut({
    shortcut: SHORTCUTS.moveDown,
    enabled: isOn,
    action: () => move(1),
  })
  useShortcut({
    shortcut: SHORTCUTS.moveUp,
    enabled: isOn,
    action: () => move(-1),
  })
  // on a button, a link or a checkbox Enter is its own
  useShortcut({
    shortcut: SHORTCUTS.openRow,
    enabled: (event) => hasRow() && !isControlTarget(event.target),
    action: () => {
      rememberKeyboardOpen(props.doctype, keyboardRow.value)
      table.value?.openKeyboardRow()
    },
  })
  useShortcut({
    shortcut: SHORTCUTS.openRowInNewTab,
    enabled: (event) => hasRow() && !isControlTarget(event.target),
    action: () => table.value?.openKeyboardRow({ newTab: true }),
  })
  useShortcut({
    shortcut: SHORTCUTS.stepBack,
    enabled: hasRow,
    action: () => (keyboardRow.value = null),
  })
}

/** Back from a record the keyboard row opened, the keyboard row starts on its row again. */
function resumeKeyboardRow(name) {
  if (keyboardRowSupported.value && takeKeyboardOpen(props.doctype, name)) {
    keyboardRow.value = findRow(name) ? String(name) : null
  }
}

defineExpose({
  resumeKeyboardRow,
  customListActions: computed(() => bulkActions.value?.customListActions),
  // the palette's "N selected" group: the bulk bar's actions, { key, label, onClick }
  selectionCount: computed(() => selection.value.length),
  // the selected rows' names, a list page script's page.selection
  selection: computed(() => selection.value),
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

/* the keyboard row stops short of the floating bars too */
.generic-list[data-room] :deep([data-reka-scroll-area-viewport]) {
  scroll-padding-bottom: 4.5rem;
}

.generic-list :deep([data-slot='list-row']:has([data-row-tint])) {
  background-color: var(--surface-gray-2);
}

/* The row actions cell stays on the page's right lane (the list's gutter), where
   the toolbar's ⋯ sits, at rest and scrolled. The free width is in a blank
   column before it. While columns pass under it, a line marks its edge, and
   its background covers them and the gutter to its right, but not the row
   divider (or the header border) on its edge pixel. */
.generic-list {
  --row-actions-gutter: 1.25rem;
  --row-actions-background: var(--surface-base);
}

.generic-list :deep([data-slot='list-cell']:has(> [data-row-actions])),
.generic-list[data-row-actions-column]
  :deep([data-slot='list-header'] > :nth-last-child(2)) {
  --row-actions-anchor: bottom;
  position: sticky;
  right: var(--row-actions-gutter);
  z-index: 1;
  align-self: stretch;
  display: flex;
  align-items: center;
  justify-content: flex-end;
}

.generic-list[data-row-actions-column]
  :deep([data-slot='list-header'] > :nth-last-child(2)) {
  --row-actions-anchor: top;
}

.generic-list
  :deep(
    [data-slot='list-row']:hover
      > [data-slot='list-cell']:has(> [data-row-actions])
  ) {
  --row-actions-background: var(--surface-gray-1);
}

.generic-list
  :deep(
    [data-slot='list-row'][data-keyboard-row]
      > [data-slot='list-cell']:has(> [data-row-actions])
  ) {
  --row-actions-background: var(--surface-gray-1);
}

.generic-list
  :deep(
    [data-slot='list-row']:has([data-row-tint])
      > [data-slot='list-cell']:has(> [data-row-actions])
  ) {
  --row-actions-background: var(--surface-gray-2);
}

.generic-list[data-pinned-stuck]
  :deep([data-slot='list-cell']:has(> [data-row-actions])),
.generic-list[data-pinned-stuck]
  :deep([data-slot='list-header'] > :nth-last-child(2)) {
  background: linear-gradient(
      var(--row-actions-background),
      var(--row-actions-background)
    )
    0 var(--row-actions-anchor) / 100% calc(100% - 1px) no-repeat;
  box-shadow:
    inset 1px 0 0 var(--outline-gray-1),
    var(--row-actions-gutter) 0 0 var(--surface-base);
}

/* A hovered or selected row ends past the cell, by the row's end padding and
   rounded, as it does at the scroll end. */
.generic-list[data-pinned-stuck]
  :deep([data-slot='list-cell']:has(> [data-row-actions])::after) {
  content: '';
  position: absolute;
  inset-block: 0;
  inset-inline-start: 100%;
  width: var(--_list-row-pad, 0px);
  border-start-end-radius: 10px;
  border-end-end-radius: 10px;
  background: var(--row-actions-background);
}
</style>
