<!-- The generic list page's Cards view at a computer: the cards over the list's
     footer (page sizes 20, 50, 100), with the List view's bulk bar while cards
     are selected and the card menu on right-click. -->
<template>
  <div
    class="relative flex min-h-0 flex-1 flex-col"
    @contextmenu="openContextMenu"
  >
    <ScrollArea ref="scroll" class="min-h-0 flex-1">
      <div class="px-5 pb-5 pt-1" :class="{ 'pb-20': selection.length }">
        <CardGrid
          v-if="loading || rows.length"
          ref="grid"
          v-model:selection="selection"
          :doctype="doctype"
          :rows="rows"
          :layout="layout"
          :cellOptions="cellOptions"
          :scriptColumns="scriptColumns"
          :rowActions="rowActions"
          :permissions="list.data?.permissions || {}"
          :loading="loading && !rows.length"
        />
      </div>
    </ScrollArea>
    <div
      v-if="!loading && !rows.length"
      class="absolute inset-0 m-auto size-max max-w-full"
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
    :pageSizes="PAGE_SIZES"
    :rowCount="rows.length"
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
import CardGrid from '@/components/Cards/CardGrid.vue'
import GenericBulkBar from '@/components/ListViews/GenericBulkBar.vue'
import GenericListFooter from '@/components/ListViews/GenericListFooter.vue'
import GenericRowContextMenu from '@/components/ListViews/GenericRowContextMenu.vue'
import ListBulkActions from '@/components/ListBulkActions.vue'
import { CARDS_PAGE_SIZES as PAGE_SIZES } from '@/utils/cards'
import { layoutBulkActions } from '@/utils/bulkLayout'
import { getBulkActionOptions } from '@/utils/genericList'
import { useListSelectionKeys } from '@/composables/listSelectionKeys'
import {
  getRowContextMenu,
  isSelectionMenu,
  keepsBrowserMenu,
} from '@/utils/rowContextMenu'
import { ScrollArea } from 'frappe-ui'
import { computed, ref, shallowRef, watch } from 'vue'

const props = defineProps({
  doctype: { type: String, required: true },
  rows: { type: Array, default: () => [] },
  // what a card shows (utils/cards getCardLayout)
  layout: { type: Object, required: true },
  cellOptions: { type: Object, default: () => ({}) },
  loading: { type: Boolean, default: false },
  pageSize: { type: Number, default: 20 },
  totalCount: { type: Number, default: 0 },
  totalCapped: { type: Boolean, default: false },
  // the list's data and reload, as ListBulkActions reads them
  list: { type: Object, required: true },
  // cards.js's columns, and the list script's rowActions and bulkActions
  scriptColumns: { type: Array, default: () => [] },
  rowActions: { type: Array, default: () => [] },
  scriptBulkActions: { type: Array, default: () => [] },
  // false: no bulk Edit or Assign To (a list script's bulkEdit)
  bulkEdit: { type: Boolean, default: true },
})

const emit = defineEmits([
  'loadMore',
  'pageSize',
  'count',
  'export',
  'selectionsChanged',
])

const scroll = ref(null)
const grid = ref(null)
const bulkActions = ref(null)
const selection = ref([])
const bulkMenuOpen = ref(false)
// the right-clicked card: {name, at, options} while its menu is open
const contextMenu = shallowRef(null)

const bulkActionOptions = computed(() =>
  getBulkActionOptions(props.list.data?.permissions, props.bulkEdit),
)
const selected = computed(() => new Set(selection.value))
const bulkLayout = computed(() =>
  layoutBulkActions(bulkActions.value?.bulkActions(selected.value, clear)),
)

function clear() {
  selection.value = []
}

watch(selection, (value) => emit('selectionsChanged', new Set(value)))
// cards that left the page (a filter, a delete) leave the selection
watch(
  () => props.rows,
  (rows) => {
    const names = new Set(rows.map((row) => row.name))
    const kept = selection.value.filter((name) => names.has(name))
    if (kept.length !== selection.value.length) selection.value = kept
  },
)

useListSelectionKeys({
  selection,
  rowNames: () => props.rows.map((row) => row.name),
  getActions: () => bulkActions.value?.bulkActions(selected.value, clear),
  hasMenu: () => bulkLayout.value.menu.length > 0,
  openMenu: () => (bulkMenuOpen.value = true),
})

function openContextMenu(event) {
  const name = event.target.closest?.('[data-row-name]')?.dataset.rowName
  if (!name || keepsBrowserMenu(event)) return
  event.preventDefault()
  const row = props.rows.find((r) => String(r.name) === name)
  if (!row) return
  contextMenu.value = {
    name: row.name,
    at: { x: event.clientX, y: event.clientY },
    options: isSelectionMenu(row.name, selection.value)
      ? getSelectionMenu()
      : grid.value.getMenu(row),
  }
}

// inside a multi-selection, the selection's bulk actions, as the List's menu has them
function getSelectionMenu() {
  return getRowContextMenu({
    selectionCount: selection.value.length,
    bulk: layoutBulkActions(
      bulkActions.value?.bulkActions(new Set(selection.value), clear),
    ),
  })
}

defineExpose({
  customListActions: computed(() => bulkActions.value?.customListActions),
  selectionCount: computed(() => selection.value.length),
  // the selected cards' names, a list page script's page.selection
  selection: computed(() => selection.value),
  selectionActions: computed(() =>
    selection.value.length
      ? bulkActions.value?.bulkActions(selected.value, clear) || []
      : [],
  ),
  get viewportElement() {
    return scroll.value?.viewportElement ?? null
  },
})
</script>
