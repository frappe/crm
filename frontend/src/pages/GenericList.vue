<template>
  <InvalidPage v-if="!doctype" />
  <template v-else>
    <PhoneListHeader
      v-if="isPhone"
      :doctype="doctype"
      :label="getDoctypeLabel(doctype)"
      :route="getDoctypeRoute(doctype)"
      :viewType="viewType"
      :canCreate="!!permissions.create"
      :pageOptions="headerOptions"
      :switchOptions="switches.options.value"
      :customActions="headerActions"
      :permissions="permissions"
      @create="create()"
      @select="selecting = true"
      @export="openExport([])"
      @breakdown="openBreakdown"
    />
    <LayoutHeader v-else>
      <template #left-header>
        <ViewBreadcrumbs
          :modelValue="menu"
          :label="getDoctypeLabel(doctype)"
          :route="getDoctypeRoute(doctype)"
        />
      </template>
      <!-- while the quick filter is customized, its Done is the one primary action -->
      <template v-if="!customizingQuickFilter" #right-header>
        <CustomActions v-if="headerActions.length" :actions="headerActions" />
        <Button
          v-if="isAdmin()"
          :label="__('Open in Desk')"
          iconLeft="lucide-external-link"
          @click="openInDesk"
        />
        <Button
          v-if="permissions.create"
          variant="solid"
          :label="__('Create')"
          iconLeft="lucide-plus"
          @click="create()"
        />
      </template>
    </LayoutHeader>
    <ErrorPage
      v-if="isNotPermitted"
      :errorTitle="__('Not permitted')"
      :errorMessage="
        __('You do not have permission to read {0}', [__(doctype)])
      "
    />
    <ErrorPage
      v-else-if="metaError"
      :errorTitle="__('Could not load {0}', [__(doctype)])"
      :errorMessage="metaError.messages?.[0] || metaError.message || ''"
    />
    <PhoneGenericList
      v-else-if="isPhone"
      ref="phoneList"
      v-model:selecting="selecting"
      :view="view"
      :viewType="viewType"
      :menu="menu"
      :fields="fields"
      :cellOptions="cellOptions"
      :records="records"
      :groups="groups"
      :totalCount="response.total || 0"
      :permissions="permissions"
      :isLoaded="isLoaded"
      :isFiltered="isFiltered"
      :pageFilter="pageFilterChip"
      :emptyState="emptyState"
      :needsSplitField="needsSplitField"
      :scriptColumns="script.columns"
      :rowActions="script.rowActions"
      :scriptBulkActions="script.bulkActions"
      @create="create"
      @export="openExport"
    />
    <!-- the controls and skeleton rows draw as soon as the meta loads -->
    <template v-else-if="doctypeMeta">
      <GenericListControls
        ref="controls"
        v-model:customizing="customizingQuickFilter"
        :view="view"
        :viewType="viewType"
        :fields="fields"
        :permissions="permissions"
        :pageFilter="pageFilterChip"
        :switchOptions="switches.options.value"
        @export="openExport([])"
        @breakdown="openBreakdown"
      />
      <!-- the server fills in the split field, so it is missing only once it answers -->
      <SplitFieldPicker
        v-if="isLoaded && needsSplitField"
        :doctype="doctype"
        :fields="fields"
        :viewLabel="viewType === 'kanban' ? __('Kanban') : __('Group By')"
        @pick="view.setSplitField"
      />
      <template v-else-if="viewType === 'kanban'">
        <GenericKanbanView
          v-if="isLoaded"
          :view="view"
          :fields="fields"
          :cellOptions="cellOptions"
          @create="create"
        />
      </template>
      <EmptyState
        v-else-if="isEmpty && !isFiltered"
        :name="doctype"
        :icon="emptyState.icon"
        :title="emptyState.title"
        :description="emptyState.description"
        :docsLink="emptyState.docsLink"
        :importDoctype="permissions.import ? doctype : ''"
        :onCreate="permissions.create ? () => create() : null"
      />
      <GenericListView
        v-else
        ref="listView"
        v-model:sort="view.sort.value"
        :doctype="doctype"
        :list="view.listModel"
        :columns="view.settings.columns || []"
        :rows="viewType === 'group_by' ? [] : records"
        :groups="groups"
        :loading="view.loading.value || (!isLoaded && !view.error.value)"
        :cellOptions="cellOptions"
        :scriptColumns="script.columns"
        :rowActions="script.rowActions"
        :scriptBulkActions="script.bulkActions"
        :pageSize="view.pageSize.value"
        :rowCount="records.length"
        :totalCount="totalCount"
        :totalCapped="isTotalCapped"
        :saveBarOpen="isSaveBarOpen"
        :canCreate="!!permissions.create"
        :likeFiltered="hasLikedFilter(view.userFilters.value, user)"
        :editing="cellSave"
        :showsFooter="calculations.isShown.value"
        :calculations="calculations.calculations.value"
        :calculationValues="calculations.values.value"
        @toggleLikeFilter="view.filterBy('_liked_by', getLikedFilter(user))"
        @loadMore="view.loadMore"
        @pageSize="view.setPageSize"
        @count="countAll"
        @selectionsChanged="(selections) => (selectionCount = selections.size)"
        @columnResize="resizeColumn"
        @applyFilter="({ fieldname, value }) => view.filterBy(fieldname, value)"
        @create="create"
        @likeDoc="likeDoc"
        @export="openExport"
        @setCalculation="calculations.set"
        @addColumn="addColumn"
      >
        <template v-if="isEmpty" #empty>
          <div class="h-64">
            <EmptyState
              :name="doctype"
              icon="funnel-x"
              top="2.5rem"
              :title="__('No matching records')"
              :description="__('Change or clear the filters to see more.')"
            >
              <template #actions>
                <Button
                  :label="__('Clear filters')"
                  iconLeft="lucide-x"
                  @click="clearFilters"
                />
              </template>
            </EmptyState>
          </div>
        </template>
      </GenericListView>
    </template>
    <GroupSummaryDialog
      v-if="viewType === 'list' && doctypeMeta"
      :doctype="doctype"
      :settings="view.settings.groupBySettings"
      :filters="resolveCurrentUser(view.filters.value, user)"
      :filterCount="Object.keys(view.userFilters.value).length"
      :canClearFilters="Boolean(Object.keys(view.userFilters.value).length)"
      :canExport="Boolean(permissions.export)"
      @update:settings="(s) => (view.settings.groupBySettings = s)"
      @filter="(f) => view.setFilters({ ...view.userFilters.value, ...f })"
      @clearFilters="view.clearFilters"
    />
    <GenericViewSaveBar
      v-if="isLoaded"
      :open="isSaveBarOpen"
      :bottom="isPhone || viewType === 'kanban' ? '0px' : LIST_FOOTER_HEIGHT"
      :label="menu.currentView.label"
      :canSave="canSaveView"
      :onSave="view.saveView"
      @discard="view.seed"
      @saveAsNew="createView"
    />
    <component
      :is="createDialog.component"
      v-if="createDialog.show && createDialog.component"
      v-model="createDialog.show"
      v-bind="createDialog.props"
      :defaults="createDialog.defaults"
    />
    <ViewModal
      v-model="viewModal.show"
      v-model:view="viewModal.view"
      :doctype="doctype"
      :options="modalOptions"
    />
    <GenericExportModal
      v-model="exportModal.show"
      :doctype="doctype"
      :filters="view.filters.value"
      :columns="view.settings.columns || []"
      :orderBy="view.orderBy.value || ''"
      :pageLength="records.length"
      :total="totalCount"
      :totalCapped="isTotalCapped"
      :selection="exportModal.selection"
    />
  </template>
</template>

<script setup>
import CustomActions from '@/components/CustomActions.vue'
import ErrorPage from '@/components/ErrorPage.vue'
import GenericKanbanView from '@/components/Kanban/GenericKanbanView.vue'
import SplitFieldPicker from '@/components/Kanban/SplitFieldPicker.vue'
import LayoutHeader from '@/components/LayoutHeader.vue'
import EmptyState from '@/components/ListViews/EmptyState.vue'
import GenericExportModal from '@/components/ListViews/GenericExportModal.vue'
import GenericListControls from '@/components/ListViews/GenericListControls.vue'
import GroupSummaryDialog from '@/components/GroupSummaryDialog.vue'
import { openBreakdown } from '@/composables/breakdown'
import GenericListView from '@/components/ListViews/GenericListView.vue'
import GenericViewSaveBar from '@/components/ListViews/GenericViewSaveBar.vue'
import PhoneGenericList from '@/components/ListViews/phone/PhoneGenericList.vue'
import PhoneListHeader from '@/components/ListViews/phone/PhoneListHeader.vue'
import ViewModal from '@/components/Modals/ViewModal.vue'
import ViewBreadcrumbs from '@/components/ViewBreadcrumbs.vue'
import { genericListCommands } from '@/components/CommandPalette/genericListCommands'
import { useFlatFilterOptions } from '@/components/CommandPalette/listCommands'
import { useGenericListView } from '@/composables/genericListView'
import { useListSwitches } from '@/composables/listSwitches'
import { usePageFilter } from '@/composables/pageFilter'
import { useListCalculations } from '@/composables/listCalculations'
import { useListCellSave } from '@/composables/listCellSave'
import { useCommandPaletteContext } from '@/composables/useCommandPalette'
import { useStatusColors } from '@/composables/useRecordStatus'
import { getSortOptions } from '@framework/ui/components/SortBy'
import { useEnrichmentReload } from '@/composables/enrichmentReload'
import { onListCreateRequest } from '@/composables/listCreateRequest'
import { useListCreate, useListScript } from '@/data/listScript'
import { getHeaderItems } from '@/data/scriptSettings'
import { useGenericViewMenu } from '@/composables/genericViewMenu'
import { isPhone } from '@/composables/phone'
import InvalidPage from '@/pages/InvalidPage.vue'
import { getMeta } from '@/stores/meta'
import { usersStore } from '@/stores/users'
import {
  getDoctypeFromSlug,
  getDoctypeLabel,
  getDoctypeNoun,
  getDoctypeRoute,
} from '@/utils/doctypeRoutes'
import {
  getAllowedViews,
  getEmptyState,
  getGroupedRows,
  getSplitFields,
} from '@/utils/genericList'
import {
  getCrmColumns,
  getGroupByField,
  getLikedFilter,
  getSettingsColumns,
  hasLikedFilter,
  isInlineEditing,
  resolveCurrentUser,
} from '@/utils/genericListView'
import { sessionStore } from '@/stores/session'
import { call, toast, usePageMeta } from 'frappe-ui'
import {
  computed,
  effectScope,
  nextTick,
  onScopeDispose,
  reactive,
  ref,
  shallowRef,
  watch,
} from 'vue'
import { onBeforeRouteLeave, useRoute, useRouter } from 'vue-router'

const props = defineProps({
  // a generic route names the doctype by its slug; a moved built-in page's route by name
  slug: { type: String, default: null },
  doctype: { type: String, default: null },
})

// ListFooter's height: py-2 around a 28px button, and its top border
const LIST_FOOTER_HEIGHT = '2.8125rem'

const route = useRoute()
const router = useRouter()
const { isAdmin, isManager } = usersStore()
const { user } = sessionStore()

// the router-view is keyed by the path and the open view, so these are fixed
const doctype = props.doctype || getDoctypeFromSlug(props.slug)
const viewType = route.params.viewType || 'list'
const viewName = route.query.view || null
const meta = doctype ? getMeta(doctype) : null
const doctypeMeta = computed(() => meta?.doctypeMeta.value)
const fields = computed(() => doctypeMeta.value?.fields || [])

// a link's own filters (Brief, import, linked records) and the list's switches
const pageFilter = usePageFilter()
const switches = useListSwitches(doctype)
const view = useGenericListView({
  doctype,
  viewType,
  viewName,
  meta: doctypeMeta,
  route,
  router,
  extraFilters: computed(() => ({
    ...switches.filters.value,
    ...pageFilter.filters.value,
  })),
  extraFields: switches.tagFields,
  pageQueryKeys: pageFilter.queryKeys,
})
const { menu, viewModal, modalOptions, createView } = useGenericViewMenu({
  doctype,
  viewType,
  viewName,
  view,
  allowedViews: computed(() => getAllowedViews(fields.value)),
})

const listView = ref(null)
// the doctype's list controllers: header, columns, rowActions, bulkActions,
// create, switches and emptyState
const script = doctype ? useListScript(doctype, view.listModel) : {}
switches.use(script)
const phoneList = ref(null)
// old setupList actions come from whichever list view is mounted
const headerActions = computed(() => [
  ...((listView.value || phoneList.value)?.customListActions || []),
  ...getHeaderItems(script),
])
// the phone list's Select mode, which the header's ⋯ turns on
const selecting = ref(false)
const customizingQuickFilter = ref(false)
const exportModal = reactive({ show: false, selection: [] })

// the filters and columns read the meta's fields, so seed the view after it
// loads; the list script's switches and a Brief's records add filters first
let started = false
watch(
  [doctypeMeta, pageFilter.ready],
  async ([value, ready]) => {
    if (!value || !ready || started) return
    started = true
    await script.ready
    view.init()
  },
  { immediate: true },
)

usePageMeta(() => ({
  title: `${getDoctypeLabel(doctype)} - ${menu.currentView.label}`,
}))

// the last response, of either view type: records or columns, totals, titles, permissions
const response = computed(() => view.data.value || {})
const records = computed(() => response.value.records || [])
const permissions = computed(() => response.value.permissions || {})
const isLoaded = computed(() => !!view.data.value)
// the view loads only after the meta, so a failed meta load shows here
const metaError = computed(() => meta?.meta.error)
const isNotPermitted = computed(() =>
  [view.error.value, metaError.value].some(
    (error) => error?.exc_type === 'PermissionError',
  ),
)
const isFiltered = computed(
  () =>
    !!Object.keys(view.userFilters.value).length || !!pageFilter.label.value,
)

// the chip that names a link's own filters, with × to clear them
const pageFilterChip = computed(() =>
  pageFilter.label.value
    ? { label: pageFilter.label.value, clear: pageFilter.clear }
    : null,
)

function clearFilters() {
  view.clearFilters()
  if (pageFilter.label.value) pageFilter.clear()
}
// no records in the latest answer; while a load runs the list draws skeleton rows
const isEmpty = computed(
  () => isLoaded.value && !view.loading.value && !records.value.length,
)
const canSaveView = computed(
  () => !!view.savedView.value && (!view.savedView.value.public || isManager()),
)

// the server counts up to a limit; the user can ask for the exact number
const totalCount = computed(
  () => view.exactTotal.value ?? response.value.total ?? 0,
)
const isTotalCapped = computed(
  () => !!response.value.total_capped && view.exactTotal.value == null,
)

// the bulk bar takes the save bar's place while rows are selected
const selectionCount = ref(0)
const isSaveBarOpen = computed(
  () => view.isModified.value && !selectionCount.value,
)

const emptyState = computed(() =>
  getEmptyState(doctype, doctypeMeta.value, script.emptyState),
)

// a Link status with coloured statuses draws as the record page's status
const statusColors = useStatusColors(doctypeMeta)

const cellOptions = computed(() => ({
  linkTitles: response.value.link_titles || {},
  meta: doctypeMeta.value,
  statusColors: statusColors.value,
  // a switch that is off marks the records it would hide (a converted lead)
  titleTags: switches.tags.value,
  formatters: {
    Currency: meta.getFormattedCurrency,
    Float: meta.getFormattedFloat,
    Percent: meta.getFormattedPercent,
  },
}))

// a Group by view splits this page's records by the field's values
const groups = computed(() => {
  if (viewType !== 'group_by') return null
  const fieldname = view.settings.groupByField
  const field = fields.value.find((f) => f.fieldname === fieldname)
  const groupByField = getGroupByField(records.value, field)
  if (!groupByField) return []
  return getGroupedRows(records.value, groupByField, {
    fields: fields.value,
    linkTitles: response.value.link_titles,
  })
})

// with no Select field the server picks none, and the user picks a Select or Link
const needsSplitField = computed(() => {
  if (viewType === 'kanban') return !view.settings.columnField
  return viewType === 'group_by' && !view.settings.groupByField
})

// a list view's cells edit in place while the view keeps Inline editing on
// and the user may write the doctype; a phone keeps its read-only cards
const isEditing = computed(
  () =>
    viewType === 'list' &&
    !isPhone.value &&
    !!permissions.value.write &&
    isInlineEditing(view.settings),
)
const calculations = useListCalculations({
  doctype,
  view,
  meta: doctypeMeta,
  canShow: () => viewType === 'list' && !isPhone.value,
  isEditing: () => isEditing.value,
})

// the cell saves, their undo stack and Ctrl/⌘+Z live only while the list edits
const cellSave = shallowRef(null)
let cellSaveScope = null
watch(
  isEditing,
  (editing) => {
    cellSaveScope?.stop()
    cellSaveScope = editing ? effectScope() : null
    cellSave.value =
      cellSaveScope?.run(() =>
        useListCellSave({
          doctype,
          meta: doctypeMeta,
          getRow: (name) => records.value.find((row) => row.name === name),
          refreshRow: view.refreshRow,
          onSaved: calculations.reload,
        }),
      ) ?? null
  },
  { immediate: true },
)
onScopeDispose(() => cellSaveScope?.stop())

// the "+" lane adds a column as Columns does, saved with the view
function addColumn({ fieldname, label }) {
  const shown = getSettingsColumns(view.settings.columns || [])
  view.settings.columns = getCrmColumns(
    [...shown, { fieldname, label }],
    fields.value,
  )
}

function resizeColumn({ fieldname, width }) {
  view.settings.columns = view.settings.columns.map((column) =>
    column.key === fieldname ? { ...column, width } : column,
  )
}

function likeDoc({ name, liked }) {
  call('frappe.desk.like.toggle_like', {
    doctype,
    name,
    add: liked ? 'No' : 'Yes',
  }).then(view.load)
}

function openExport(selection = []) {
  exportModal.selection = [...selection]
  exportModal.show = true
  // exporting every record needs their real number, not the capped one
  if (isTotalCapped.value) countAll()
}

function countAll() {
  view
    .getExactTotal()
    .catch((error) =>
      toast.error(error.messages?.[0] || __('Could not count the records')),
    )
}

// a record opened from here comes back to the same rows, scrolled as they were
onBeforeRouteLeave((to) => {
  const isOwnRecord =
    to.name === 'Generic Record' && to.params.slug === props.slug
  const viewport = listView.value?.viewportElement
  view.saveScrollTop(isOwnRecord && viewport ? viewport.scrollTop : null)
})

const stopScrollRestore = watch(
  () => !!records.value.length && listView.value?.viewportElement,
  async (viewport) => {
    if (!viewport) return
    stopScrollRestore()
    const scrollTop = view.takeScrollTop()
    if (!scrollTop) return
    await nextTick()
    viewport.scrollTop = scrollTop
  },
)

// a list script's `create` replaces Quick Entry: a function, or a dialog component
const { create, dialog: createDialog } = useListCreate(
  doctype,
  script,
  (doc) => {
    if (doc?.name) router.push(getDoctypeRoute(doctype, doc.name))
  },
)

// a deal's logo shows as soon as its enrichment fills it
useEnrichmentReload(doctype, () => view.load())

// the palette's "Create lead" opens this page, then its create
onListCreateRequest(doctype, () => create())

// the phone header keeps it in its ⋯ menu
const headerOptions = computed(() =>
  isAdmin()
    ? [
        {
          label: __('Open in Desk'),
          icon: 'lucide-external-link',
          onClick: openInDesk,
        },
      ]
    : [],
)

function openInDesk() {
  const slug = doctype.toLowerCase().replace(/ /g, '-')
  window.open(`/app/${slug}`, '_blank')
}

const controls = ref(null)
// the palette reads and sets the filters as the toolbar does
const paletteFilters = {
  getQuick: () => controls.value?.quickFilterFields || [],
  loadOthers: async () => fields.value,
  getValue: (field) => {
    const value = view.userFilters.value[field.fieldname]
    return Array.isArray(value) ? String(value[1] ?? '') : value
  },
  apply: (field, value) => view.filterBy(field.fieldname, value),
  isFiltered: () => isFiltered.value,
  clear: clearFilters,
}
const flatFilterOptions = useFlatFilterOptions(paletteFilters.getQuick)

useCommandPaletteContext(() =>
  doctypeMeta.value && !isNotPermitted.value
    ? genericListCommands(paletteContext())
    : [],
)

function paletteContext() {
  const list = listView.value || phoneList.value
  return {
    group: getDoctypeLabel(doctype),
    doctype,
    noun: getDoctypeNoun(doctype),
    plural: getDoctypeLabel(doctype),
    create: permissions.value.create ? () => create() : null,
    headerActions: headerActions.value,
    openInDesk: isAdmin() ? openInDesk : null,
    viewGroups: menu.viewsDropdownOptions,
    viewActions: getOpenViewActions(),
    currentView: menu.currentView.label,
    unsaved: view.isModified.value
      ? {
          canSave: canSaveView.value,
          save: view.saveView,
          saveAsNew: createView,
          discard: view.seed,
        }
      : null,
    filters: paletteFilters,
    flatFilterOptions: flatFilterOptions.value,
    sort: {
      options: getSortOptions(fields.value),
      current: view.sort.value,
      set: (sort) => (view.sort.value = sort),
    },
    split: viewType === 'list' ? null : getPaletteSplit(),
    controls: getPaletteControls(),
    openControl: (name) => controls.value?.openControl(name),
    moreOptions: controls.value?.moreOptions || [],
    refresh: view.load,
    selection: {
      count: list?.selectionCount || 0,
      actions: list?.selectionActions || [],
    },
  }
}

// the view menu's actions for the open view, as its crumb's menu lists them
function getOpenViewActions() {
  const options = menu.viewsDropdownOptions.flatMap((group) => group.options)
  const open = options.find((option) => option.selected)
  return open ? menu.viewActions(open, () => {}) : []
}

function getPaletteSplit() {
  const isKanban = viewType === 'kanban'
  return {
    title: isKanban ? 'Kanban columns by' : 'Group by',
    options: getSplitFields(fields.value).map((field) => ({
      fieldname: field.fieldname,
      label: __(field.label),
    })),
    current: isKanban ? view.settings.columnField : view.settings.groupByField,
    set: view.setSplitField,
  }
}

// a phone draws no toolbar
function getPaletteControls() {
  if (!controls.value || customizingQuickFilter.value) return []
  return viewType === 'kanban'
    ? [['kanban', 'Kanban settings', 'settings-2']]
    : [['columns', 'Edit columns', 'columns-3']]
}
</script>
