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
    <LayoutHeader v-else :menuGroups="pageMenu">
      <template #left-header>
        <ViewBreadcrumbs
          v-model:menuOpen="viewMenuOpen"
          :modelValue="menu"
          :label="getDoctypeLabel(doctype)"
          :route="getDoctypeRoute(doctype)"
          :shortcut="SHORTCUTS.switchView"
        />
      </template>
      <!-- while the quick filter is customized, its Done is the one primary action -->
      <template v-if="!customizingQuickFilter" #right-header>
        <!-- buttons with their own menu keep the browser's on a right-click -->
        <div class="contents" @contextmenu="keepOwnMenus">
          <CustomActions v-if="headerActions.length" :actions="headerActions" />
        </div>
        <Button
          v-if="isAdmin()"
          :label="__('Open in Desk')"
          iconLeft="lucide-external-link"
          @click="openInDesk"
        />
        <ShortcutTooltip
          v-if="permissions.create"
          :label="__('Create')"
          :combo="getShortcutCombo(SHORTCUTS.create)"
        >
          <Button
            variant="solid"
            :label="createOption.label"
            :iconLeft="createOption.icon"
            @click="create()"
          />
        </ShortcutTooltip>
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
      :rowTitle="script.rowTitle"
      :scriptBulkActions="script.bulkActions"
      :bulkEdit="script.bulkEdit !== false"
      :cardMenu="hasCardMenu"
      :cardLayout="cardLayout"
      :cardColumns="cards.columns"
      @create="create"
      @export="openExport"
    />
    <!-- the controls and skeleton rows draw as soon as the meta loads; a
         right-click on the toolbar or the list's empty space opens the page's menu -->
    <ActionContextMenu v-else-if="doctypeMeta" :groups="pageMenu">
      <div
        class="flex min-h-0 min-w-0 flex-1 flex-col"
        @contextmenu="keepOwnMenus"
      >
        <GenericListControls
          ref="controls"
          v-model:customizing="customizingQuickFilter"
          :view="view"
          :viewType="viewType"
          :fields="fields"
          :meta="doctypeMeta"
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
          :fields="splitFields"
          :viewLabel="viewType === 'kanban' ? __('Kanban') : __('Group By')"
          @pick="view.setSplitField"
        />
        <template v-else-if="viewType === 'kanban'">
          <GenericKanbanView
            v-if="isLoaded"
            :view="view"
            :fields="fields"
            :cellOptions="cellOptions"
            :cardMenu="hasCardMenu"
            :rowActions="script.rowActions"
            :scriptBulkActions="script.bulkActions"
            :bulkEdit="script.bulkEdit !== false"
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
          :createShortcut="SHORTCUTS.create"
          menu
        />
        <GenericCardsView
          v-else-if="viewType === 'cards'"
          ref="listView"
          :doctype="doctype"
          :rows="records"
          :layout="cardLayout"
          :list="view.listModel"
          :loading="view.loading.value || (!isLoaded && !view.error.value)"
          :cellOptions="cellOptions"
          :scriptColumns="cards.columns"
          :rowActions="script.rowActions"
          :scriptBulkActions="script.bulkActions"
          :bulkEdit="script.bulkEdit !== false"
          :pageSize="view.pageSize.value"
          :totalCount="totalCount"
          :totalCapped="isTotalCapped"
          @loadMore="view.loadMore"
          @pageSize="view.setPageSize"
          @count="countAll"
          @selectionsChanged="
            (selections) => (selectionCount = selections.size)
          "
          @export="openExport"
        >
          <template #empty>
            <!-- flex: its menu's trigger fills the space -->
            <div class="flex h-64">
              <EmptyState
                :name="doctype"
                icon="funnel-x"
                top="2.5rem"
                :title="__('No matching records')"
                :description="__('Change or clear the filters to see more.')"
                :actions="[clearFiltersAction]"
                menu
              />
            </div>
          </template>
        </GenericCardsView>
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
          :bulkEdit="script.bulkEdit !== false"
          :pageSize="view.pageSize.value"
          :rowCount="records.length"
          :totalCount="totalCount"
          :totalCapped="isTotalCapped"
          :saveBarOpen="isSaveBarOpen"
          :canCreate="!!permissions.create"
          :likeFiltered="hasLikedFilter(view.userFilters.value, user)"
          :columnMenu="columnMenu"
          @toggleLikeFilter="view.filterBy('_liked_by', getLikedFilter(user))"
          @loadMore="view.loadMore"
          @pageSize="view.setPageSize"
          @count="countAll"
          @selectionsChanged="
            (selections) => (selectionCount = selections.size)
          "
          @columnResize="resizeColumn"
          @columnReset="resetColumn"
          @applyFilter="
            ({ fieldname, value }) => view.filterBy(fieldname, value)
          "
          @create="create"
          @likeDoc="likeDoc"
          @export="openExport"
        >
          <template v-if="isEmpty" #empty>
            <!-- flex: its menu's trigger fills the space -->
            <div class="flex h-64">
              <EmptyState
                :name="doctype"
                icon="funnel-x"
                top="2.5rem"
                :title="__('No matching records')"
                :description="__('Change or clear the filters to see more.')"
                :actions="[clearFiltersAction]"
                menu
              />
            </div>
          </template>
        </GenericListView>
      </div>
    </ActionContextMenu>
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
import ActionContextMenu from '@/components/ContextMenu/ActionContextMenu.vue'
import {
  getListPageGroups,
  hasOwnMenu,
} from '@/components/ContextMenu/listMenu'
import CustomActions from '@/components/CustomActions.vue'
import ErrorPage from '@/components/ErrorPage.vue'
import GenericCardsView from '@/components/Cards/GenericCardsView.vue'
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
import { useListColumnMenu } from '@/composables/listColumnMenu'
import { useListAutoReload } from '@/composables/listAutoReload'
import { useListSwitches } from '@/composables/listSwitches'
import { usePageFilter } from '@/composables/pageFilter'
import { useCommandPaletteContext } from '@/composables/useCommandPalette'
import { useShortcut } from '@/composables/useKeyboardShortcuts'
import { SHORTCUTS, getShortcutCombo } from '@/utils/shortcuts'
import ShortcutTooltip from '@/components/ShortcutTooltip.vue'
import { useStatusColors } from '@/composables/useRecordStatus'
import { getSortOptions } from '@framework/ui/components/SortBy'
import { useEnrichmentReload } from '@/composables/enrichmentReload'
import { isDialogRecord } from '@/pageFiles/views'
import { onRecordDialogWrite } from '@/utils/recordDialog'
import { onListCreateRequest } from '@/composables/listCreateRequest'
import { useCardsScript, useListCreate, useListScript } from '@/data/listScript'
import { preloadRecordScript } from '@/data/script'
import { getQuickEntryLayout } from '@/data/quickEntryLayout'
import { getHeaderItems } from '@/data/scriptSettings'
import { useGenericViewMenu } from '@/composables/genericViewMenu'
import { provideListView, useReturnMark } from '@/composables/listRecordRoute'
import { isPhone } from '@/composables/phone'
import InvalidPage from '@/pages/InvalidPage.vue'
import { getMeta } from '@/stores/meta'
import { usersStore } from '@/stores/users'
import {
  getDoctypeFromSlug,
  getDoctypeLabel,
  getDoctypeNoun,
  getDoctypeRoute,
  getRouteRecord,
  STANDARD_PAGE_QUERY,
} from '@/utils/doctypeRoutes'
import { getCardFields, getCardLayout } from '@/utils/cards'
import {
  getAllowedViews,
  getEmptyState,
  getGroupedRows,
  getViewSplitFields,
  withStandardUserFields,
} from '@/utils/genericList'
import {
  getGroupByField,
  getLikedFilter,
  hasLikedFilter,
  resolveCurrentUser,
} from '@/utils/genericListView'
import { sessionStore } from '@/stores/session'
import { call, toast, usePageMeta } from 'frappe-ui'
import { computed, nextTick, reactive, ref, watch, watchEffect } from 'vue'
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
// the records this list opens lead back to this view
provideListView(viewType, viewName)
const meta = doctype ? getMeta(doctype) : null
const doctypeMeta = computed(() => meta?.doctypeMeta.value)
const fields = computed(() => doctypeMeta.value?.fields || [])
const splitFields = computed(() => getViewSplitFields(fields.value, viewType))

// a link's own filters (Brief, import, linked records) and the list's switches;
// the list script (set below, read at render) may name a link's filters on the chip
const pageFilter = usePageFilter(() => script.pageFilterLabel)
const switches = useListSwitches(doctype)
// the list script's fetch; the script needs the view, so it fills this later
const fetchFields = ref([])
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
  fetchFields,
  // ?standard=1 (pageFiles/pages.js) is not a filter: the URL keeps it
  pageQueryKeys: [...pageFilter.queryKeys, STANDARD_PAGE_QUERY],
})
const { menu, viewModal, modalOptions, createView } = useGenericViewMenu({
  doctype,
  viewType,
  viewName,
  view,
  allowedViews: computed(() => getAllowedViews(fields.value, doctype)),
})

const listView = ref(null)
// the doctype's list controllers: header, columns, rowActions, bulkActions,
// create, switches, emptyState and fetch
const script = doctype ? useListScript(doctype, view.listModel) : {}
// a Cards view's cards.js: what a card shows, and so the fields its rows load
const cards =
  doctype && viewType === 'cards' ? useCardsScript(doctype, view.listModel) : {}
const cardLayout = computed(() => getCardLayout(cards, doctypeMeta.value))
switches.use(script)
watchEffect(
  () =>
    (fetchFields.value = [
      ...(script.fetch || []),
      ...(viewType === 'cards'
        ? getCardFields(cardLayout.value, doctypeMeta.value)
        : []),
    ]),
)
const phoneList = ref(null)
// a list page script's page.selection
script.selection = computed(
  () => (listView.value || phoneList.value)?.selection || [],
)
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
// loads; a Brief's records add filters first, and the list script's switches
// before the first load
let started = false
watch(
  [doctypeMeta, pageFilter.ready],
  ([value, ready]) => {
    if (!value || !ready || started) return
    started = true
    view.init(Promise.all([script.ready, cards.ready]))
  },
  { immediate: true },
)

usePageMeta(() => ({
  title: `${getDoctypeLabel(doctype)} - ${menu.currentView.label}`,
}))

// the last response, of either view type: records or columns, totals, titles, permissions
const response = computed(() => view.data.value || {})
const records = computed(() => response.value.records || [])
// a list script's `import: false` hides Import wherever the list offers it
const permissions = computed(() => {
  const allowed = { ...response.value.permissions }
  if (script.import === false) allowed.import = false
  // the DocType page edits doctypes; making one is not in CRM yet
  if (doctype === 'DocType') allowed.create = false
  return allowed
})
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

const clearFiltersAction = {
  label: __('Clear filters'),
  icon: 'lucide-x',
  onClick: clearFilters,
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
  formatters: {
    Currency: meta.getFormattedCurrency,
    Float: meta.getFormattedFloat,
    Percent: meta.getFormattedPercent,
  },
}))

// a Group by view splits this page's records by the field's values
const groups = computed(() => {
  if (viewType !== 'group_by') return null
  // owner and modified_by are in no meta, and old views group by owner
  const groupFields = withStandardUserFields(fields.value)
  const fieldname = view.settings.groupByField
  const field = groupFields.find((f) => f.fieldname === fieldname)
  const groupByField = getGroupByField(records.value, field)
  if (!groupByField) return []
  return getGroupedRows(records.value, groupByField, {
    fields: groupFields,
    linkTitles: response.value.link_titles,
  })
})

// a kanban with no Select field, or a Group by view saved with no field, asks for one
const needsSplitField = computed(() => {
  if (viewType === 'kanban') return !view.settings.columnField
  return viewType === 'group_by' && !view.settings.groupByField
})

function resizeColumn({ fieldname, width }) {
  view.settings.columns = view.settings.columns.map((column) =>
    column.key === fieldname ? { ...column, width } : column,
  )
}

// a reset drops the width, so the column shares the list's width again
function resetColumn({ fieldname }) {
  resizeColumn({ fieldname, width: undefined })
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
  const isOwnRecord = getRouteRecord(to)?.doctype === doctype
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

// the row of the record just left is marked on the way back; a record the
// keyboard row opened puts the keyboard row back on it
useReturnMark(doctype, isLoaded, (name) =>
  listView.value?.resumeKeyboardRow?.(name),
)

// a list script's `create` replaces Quick Entry: a function, or a dialog component
const { create, dialog: createDialog } = useListCreate(
  doctype,
  script,
  (doc) => {
    if (doc?.name) {
      router.push(
        getDoctypeRoute(doctype, doc.name, { viewType, view: viewName }),
      )
    }
  },
)

// a list script's autoReload, such as Data Import's while an import runs
useListAutoReload({
  autoReload: () => script.autoReload,
  rows: records,
  isLoading: () => view.loading.value,
  reload: () => view.load(),
})
// a deal's logo shows as soon as its enrichment fills it
useEnrichmentReload(doctype, () => view.load())
// a record saved or deleted in its dialog over this list
onRecordDialogWrite(doctype, () => view.load())
// a card that opens a dialog, not a page, has the dialog's actions in its ⋯
const hasCardMenu = isDialogRecord(doctype)
// a dialog record's record.js (and its body) and its Quick Entry layout load
// with the list, so a click opens the body or the form at once, in its shape
if (hasCardMenu) {
  preloadRecordScript(doctype)
  getQuickEntryLayout(doctype)
}

// the palette's "Create lead" opens this page, then its create
onListCreateRequest(doctype, () => create())

useShortcut({
  shortcut: SHORTCUTS.create,
  enabled: () => Boolean(doctype && permissions.value.create),
  action: () => create(),
})
// the toolbar's ⋯; a selection's More comes first (GenericListView)
useShortcut({
  shortcut: SHORTCUTS.moreMenu,
  enabled: () => Boolean(controls.value),
  action: () => controls.value.openMore(),
})
// F, V and R open the toolbar's Filter and the crumb's view menu, and reload
const viewMenuOpen = ref(false)
const hasToolbar = () =>
  Boolean(controls.value) && !customizingQuickFilter.value
useShortcut({
  shortcut: SHORTCUTS.filter,
  enabled: hasToolbar,
  action: () => controls.value.openFilter(),
})
useShortcut({
  shortcut: SHORTCUTS.switchView,
  enabled: () => !isPhone.value,
  action: () => (viewMenuOpen.value = true),
})
useShortcut({
  shortcut: SHORTCUTS.refresh,
  enabled: () => started,
  action: () => view.load(),
})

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

const createOption = {
  label: __('Create'),
  icon: 'lucide-plus',
  shortcut: SHORTCUTS.create,
  onClick: () => create(),
}
// the right-click menu of the header, the toolbar and the list's empty space:
// Create, then Filter and the toolbar's More items; none while the quick
// filter is customized
const pageMenu = computed(() =>
  hasToolbar()
    ? getListPageGroups({
        create: permissions.value.create ? createOption : null,
        toolbarOptions: controls.value.menuOptions,
      })
    : [],
)

// a right-click on a control with its own menu, or on the bulk bar, keeps
// the browser's menu, not the page's
function keepOwnMenus(event) {
  if (hasOwnMenu(event.target)) event.stopPropagation()
}
// the header's right-click menu edits the view's columns, filters and Group by
const columnMenu = useListColumnMenu({
  view,
  viewType,
  fields,
  router,
  openFilter: (fieldname) => controls.value?.openFilter(fieldname),
})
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
    hasFilterKey: hasToolbar(),
    keys: !isPhone.value,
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
    options: splitFields.value.map((field) => ({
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
  if (viewType === 'cards') return []
  return viewType === 'kanban'
    ? [['kanban', 'Kanban settings', 'settings-2']]
    : [['columns', 'Edit columns', 'columns-3']]
}
</script>
