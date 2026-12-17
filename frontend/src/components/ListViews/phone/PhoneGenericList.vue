<!-- The generic list page's body at phone width: the control row, then rows, groups or a kanban that pull to refresh. -->
<template>
  <PhoneListControls
    :view="view"
    :viewType="viewType"
    :menu="menu"
    :fields="fields"
    :meta="cellOptions.meta"
  />
  <!-- the filters a link brought (Brief, import, linked records) -->
  <div v-if="pageFilter" class="flex shrink-0 px-4 pt-2">
    <Button
      size="sm"
      class="max-w-full"
      :label="pageFilter.label"
      iconRight="lucide-x"
      @click="pageFilter.clear"
    />
  </div>
  <SplitFieldPicker
    v-if="needsSplitField"
    class="px-4"
    :doctype="view.doctype"
    :fields="fields"
    :viewLabel="viewType === 'kanban' ? __('Kanban') : __('Group By')"
    @pick="view.setSplitField"
  />
  <PullToRefresh v-else :onRefresh="refresh" class="min-h-0 flex-1">
    <CardGrid
      v-if="viewType === 'cards' && (!isLoaded || records.length)"
      v-model:selection="selection"
      v-model:selecting="selecting"
      class="px-4 pb-1 pt-2"
      :doctype="view.doctype"
      :rows="records"
      :layout="cardLayout"
      :cellOptions="cellOptions"
      :scriptColumns="cardColumns"
      :rowActions="rowActions"
      :permissions="permissions"
      :loading="!isLoaded"
    />
    <div
      v-if="!isLoaded && viewType !== 'cards'"
      class="flex flex-col divide-y divide-outline-gray-1"
      :aria-label="__('Loading')"
    >
      <div v-for="i in 8" :key="i" class="flex h-15 items-center gap-3 px-4">
        <Skeleton v-if="imageField" class="size-8 rounded-full" />
        <div class="flex flex-1 flex-col gap-2">
          <Skeleton
            class="h-3.5"
            :style="{ width: `${8 + ((i * 5) % 6)}rem` }"
          />
          <Skeleton class="h-3 w-32" />
        </div>
        <Skeleton class="h-5 w-16 rounded-full" />
      </div>
    </div>
    <template v-else-if="!isLoaded" />
    <PhoneKanban
      v-else-if="viewType === 'kanban'"
      :view="view"
      :fields="fields"
      :cellOptions="cellOptions"
      :canCreate="!!permissions.create"
      :cardMenu="cardMenu"
      @create="(values) => emit('create', values)"
    />
    <template v-else-if="records.length">
      <PhoneListRows
        v-if="viewType !== 'cards'"
        v-model:selection="selection"
        v-model:selecting="selecting"
        :doctype="view.doctype"
        :rows="records"
        :groups="groups"
        :columns="view.settings.columns || []"
        :cellOptions="cellOptions"
        :groupByField="groups ? view.settings.groupByField : ''"
        :canCreate="!!permissions.create"
        :scriptColumns="scriptColumns"
        :rowActions="rowActions"
        :rowTitle="rowTitle"
        @filter="({ fieldname, value }) => view.filterBy(fieldname, value)"
        @create="(values) => emit('create', values)"
      />
      <div class="flex items-center justify-between gap-2 px-4 py-4">
        <span class="text-sm tabular-nums text-ink-gray-5">
          {{ __('{0} of {1}', [records.length, totalCount]) }}
        </span>
        <Button
          v-if="records.length < totalCount"
          :label="__('Load more')"
          :loading="view.loading.value"
          @click="view.loadMore"
        />
      </div>
    </template>
    <div
      v-else
      class="flex flex-col items-center gap-3 px-8 pt-[14vh] text-center"
    >
      <div class="rounded-full bg-surface-gray-2 p-3 text-ink-gray-5">
        <span
          v-if="isFiltered"
          class="lucide-filter-x block size-6"
          aria-hidden="true"
        />
        <Icon v-else :icon="emptyState.icon || 'file-text'" class="size-6" />
      </div>
      <p class="text-base-medium text-ink-gray-8">
        {{
          isFiltered
            ? __('No {0} match these filters', [getDoctypeLabel(view.doctype)])
            : emptyState.title
        }}
      </p>
      <p
        v-if="!isFiltered && emptyState.description"
        class="text-p-sm text-ink-gray-5"
      >
        {{ emptyState.description }}
      </p>
      <div class="mt-2 flex flex-wrap justify-center gap-2">
        <Button
          v-if="isFiltered"
          iconLeft="lucide-x"
          :label="__('Clear filters')"
          @click="clearFilters"
        />
        <template v-else>
          <Button
            v-if="permissions.create"
            variant="solid"
            iconLeft="lucide-plus"
            :label="__('Create')"
            @click="emit('create')"
          />
          <Button
            v-if="permissions.import"
            iconLeft="lucide-upload"
            :label="__('Import')"
            @click="openDataImport(view.doctype)"
          />
          <Button
            v-if="emptyState.docsLink"
            iconLeft="lucide-external-link"
            :label="__('Documentation')"
            :href="emptyState.docsLink"
          />
        </template>
      </div>
    </div>
  </PullToRefresh>
  <PhoneSelectionBar
    v-if="selecting"
    v-model:selection="selection"
    :actions="sheetActions"
    :title="sheetTitle"
    :total="records.length"
    @selectAll="selection = records.map((record) => record.name)"
    @done="stopSelecting"
  />
  <ListBulkActions
    v-if="view.listModel.data"
    ref="bulkActions"
    :modelValue="view.listModel"
    :doctype="view.doctype"
    :options="bulkActionOptions"
    :scriptActions="scriptBulkActions"
    @export="(selected) => emit('export', [...selected])"
  />
</template>

<script setup>
import CardGrid from '@/components/Cards/CardGrid.vue'
import Icon from '@/components/Icon.vue'
import SplitFieldPicker from '@/components/Kanban/SplitFieldPicker.vue'
import PhoneKanban from '@/components/Kanban/phone/PhoneKanban.vue'
import ListBulkActions from '@/components/ListBulkActions.vue'
import PhoneListControls from '@/components/ListViews/phone/PhoneListControls.vue'
import PhoneListRows from '@/components/ListViews/phone/PhoneListRows.vue'
import PhoneSelectionBar from '@/components/ListViews/phone/PhoneSelectionBar.vue'
import PullToRefresh from '@/components/PullToRefresh.vue'
import { useBackClose } from '@/composables/phone'
import { openDataImport } from '@/composables/dataImportDialog'
import { copyToClipboard } from '@/utils'
import { getCardTitle } from '@/utils/cards'
import { getDoctypeLabel } from '@/utils/doctypeRoutes'
import { useRecordRoute } from '@/composables/listRecordRoute'
import { getBulkActionOptions } from '@/utils/genericList'
import {
  getPhoneRowActions,
  getPhoneRowParts,
  getPhoneTitle,
} from '@/utils/genericListPhone'
import { endsSelect, getOneRecordSheet } from '@/utils/phoneSelection'
import { getStandardRecordOpener } from '@/pageFiles/standardPage'
import { Skeleton } from 'frappe-ui'
import { computed, ref, watch } from 'vue'
import { useRouter } from 'vue-router'

const BULK_ICONS = {
  Edit: 'lucide-pencil',
  Delete: 'lucide-trash-2',
  'Assign To': 'lucide-user-plus',
  'Clear Assignment': 'lucide-user-minus',
  Export: 'lucide-download',
  Submit: 'lucide-check-check',
  Cancel: 'lucide-ban',
}

const props = defineProps({
  view: { type: Object, required: true },
  viewType: { type: String, required: true },
  // the view crumb's menu: the view types and saved views
  menu: { type: Object, required: true },
  fields: { type: Array, default: () => [] },
  // linkTitles, meta and formatters, as GenericCell takes them
  cellOptions: { type: Object, default: () => ({}) },
  records: { type: Array, default: () => [] },
  // [{label, group, rows}] for a Group by view
  groups: { type: Array, default: null },
  totalCount: { type: Number, default: 0 },
  permissions: { type: Object, default: () => ({}) },
  isLoaded: { type: Boolean, default: false },
  isFiltered: { type: Boolean, default: false },
  // `{ label, clear }` for the filters a link to the page brought, or null
  pageFilter: { type: Object, default: null },
  // the empty list's title, description, docs link and icon (getEmptyState)
  emptyState: { type: Object, default: () => ({}) },
  needsSplitField: { type: Boolean, default: false },
  // a list script's columns ({fieldname, format, component}), rowActions and bulkActions
  scriptColumns: { type: Array, default: () => [] },
  rowActions: { type: Array, default: () => [] },
  // a list script's (row) => title for each row
  rowTitle: { type: Function, default: null },
  scriptBulkActions: { type: Array, default: () => [] },
  // false: no bulk Edit or Assign To (a list script's bulkEdit)
  bulkEdit: { type: Boolean, default: true },
  // each kanban card gets a ⋯ with its record's actions
  cardMenu: { type: Boolean, default: false },
  // a Cards view's card (utils/cards getCardLayout) and cards.js's columns
  cardLayout: { type: Object, default: null },
  cardColumns: { type: Array, default: () => [] },
})

const emit = defineEmits(['create', 'export'])

const { conditions } = props.view

// on while the header's Select is on; rows then pick instead of opening
const selecting = defineModel('selecting', { type: Boolean, default: false })

const router = useRouter()
const getRecordRoute = useRecordRoute()
const bulkActions = ref(null)
const selection = ref([])
const imageField = computed(() => props.cellOptions.meta?.image_field)

watch(selecting, (on) => !on && (selection.value = []))
// unpicking the last row ends Select, as does Back
watch(selection, (now, before) => {
  if (selecting.value && endsSelect(before, now)) stopSelecting()
})
useBackClose(() => selecting.value, stopSelecting)

function clearFilters() {
  conditions.value = []
  props.pageFilter?.clear()
}
// another filter or sort can hide picked rows, so the pick starts again; the
// page is remade for another view
watch(
  () => JSON.stringify([props.view.filters.value, props.view.orderBy.value]),
  () => (selection.value = []),
)

const bulkActionOptions = computed(() =>
  getBulkActionOptions(props.permissions, props.bulkEdit),
)

const selectionActions = computed(() => {
  const actions = bulkActions.value?.bulkActions(
    new Set(selection.value),
    stopSelecting,
  )
  const options = (actions || []).map((action) => {
    const key = Object.keys(BULK_ICONS).find((k) => __(k) === action.label)
    return {
      label: action.label,
      icon: BULK_ICONS[key],
      theme: key === 'Delete' ? 'red' : 'gray',
      onClick: () => action.onClick(),
    }
  })
  // Delete goes last, away from the thumb's first tap
  return options.sort((a, b) => (a.theme === 'red') - (b.theme === 'red'))
})

// one picked record: the sheet is its menu, titled with its name
const picked = computed(() =>
  selection.value.length === 1
    ? props.records.find((record) => record.name === selection.value[0])
    : null,
)
const sheetTitle = computed(() =>
  picked.value
    ? getRecordTitle(picked.value)
    : __('{0} selected', [selection.value.length]),
)
const sheetActions = computed(() => {
  const record = picked.value
  if (!record) return selectionActions.value
  // Copy link and row actions end Select, as the bulk actions do
  const thenStop = (option) => ({
    ...option,
    onClick: (...args) => {
      option.onClick?.(...args)
      stopSelecting()
    },
  })
  return getOneRecordSheet({
    openStandard: getStandardRecordOpener(
      router,
      props.view.doctype,
      getRecordRoute(props.view.doctype, record.name),
    ),
    copyLink: () => copyLink(record),
    rowOptions: getPhoneRowActions(props.rowActions, record),
    bulkOptions: selectionActions.value,
  }).map((group, index) =>
    index === 0 ? { ...group, options: group.options.map(thenStop) } : group,
  )
})

function getRecordTitle(record) {
  if (props.viewType === 'cards' && props.cardLayout) {
    return getCardTitle(record, props.cardLayout, props.cardColumns)
  }
  const parts = getPhoneRowParts(
    props.view.settings.columns || [],
    props.cellOptions.meta,
  )
  return getPhoneTitle(record, parts, props.scriptColumns, props.rowTitle)
}

function copyLink(record) {
  const route = router.resolve(getRecordRoute(props.view.doctype, record.name))
  copyToClipboard(new URL(route.href, window.location.origin).href)
}

function stopSelecting() {
  selecting.value = false
}

function refresh() {
  props.view.load()
  return props.view.resource.promise?.catch(() => {})
}

defineExpose({
  customListActions: computed(() => bulkActions.value?.customListActions),
  // the palette's "N selected" group: the Select bar's actions, { key, label, onClick }
  selectionCount: computed(() => selection.value.length),
  // the selected rows' names, a list page script's page.selection
  selection: computed(() => selection.value),
  selectionActions: computed(() =>
    selection.value.length
      ? bulkActions.value?.bulkActions(
          new Set(selection.value),
          stopSelecting,
        ) || []
      : [],
  ),
})
</script>
