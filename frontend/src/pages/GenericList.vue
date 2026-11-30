<template>
  <InvalidPage v-if="!doctype" />
  <template v-else>
    <PhoneListHeader
      v-if="isPhone"
      :doctype="doctype"
      :label="__(doctype)"
      :route="getDoctypeRoute(doctype)"
      :viewType="viewType"
      :canCreate="!!permissions.create"
      :pageOptions="headerOptions"
      :customActions="headerActions"
      :permissions="permissions"
      @create="create()"
      @select="selecting = true"
      @export="openExport([])"
    />
    <LayoutHeader v-else>
      <template #left-header>
        <ViewBreadcrumbs
          :modelValue="menu"
          :label="__(doctype)"
          :route="getDoctypeRoute(doctype)"
        />
      </template>
      <template #right-header>
        <CustomActions v-if="headerActions.length" :actions="headerActions" />
        <Dropdown v-if="headerOptions.length" :options="headerOptions">
          <Button
            :tooltip="__('More Options')"
            :aria-label="__('More Options')"
            icon="lucide-more-horizontal"
          />
        </Dropdown>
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
      :needsSplitField="needsSplitField"
      :scriptColumns="script.columns"
      :rowActions="script.rowActions"
      :scriptBulkActions="script.bulkActions"
      @create="create"
      @export="openExport"
    />
    <template v-else-if="isLoaded">
      <GenericListControls
        :view="view"
        :viewType="viewType"
        :fields="fields"
        :permissions="permissions"
        @export="openExport([])"
      />
      <SplitFieldPicker
        v-if="needsSplitField"
        :doctype="doctype"
        :fields="fields"
        :viewLabel="viewType === 'kanban' ? __('Kanban') : __('Group By')"
        @pick="view.setSplitField"
      />
      <GenericKanbanView
        v-else-if="viewType === 'kanban'"
        :view="view"
        :fields="fields"
        :cellOptions="cellOptions"
        @create="create"
      />
      <GenericListView
        v-else-if="records.length"
        ref="listView"
        v-model:sort="view.sort.value"
        :doctype="doctype"
        :list="view.listModel"
        :columns="view.settings.columns || []"
        :rows="viewType === 'group_by' ? [] : records"
        :groups="groups"
        :loading="view.resource.loading"
        :cellOptions="cellOptions"
        :scriptColumns="script.columns"
        :rowActions="script.rowActions"
        :scriptBulkActions="script.bulkActions"
        :pageSize="view.pageSize.value"
        :rowCount="records.length"
        :totalCount="response.total || 0"
        @loadMore="view.loadMore"
        @pageSize="view.setPageSize"
        @columnResize="resizeColumn"
        @applyFilter="({ fieldname, value }) => view.filterBy(fieldname, value)"
        @likeDoc="likeDoc"
        @export="openExport"
      />
      <EmptyState
        v-else
        :name="doctype"
        :title="__('No {0} yet', [__(doctype)])"
        :description="doctypeMeta?.description || ''"
        :filtered="isFiltered"
        :importDoctype="permissions.import ? doctype : ''"
        :onCreate="permissions.create ? () => create() : null"
      />
    </template>
    <GenericViewSaveBar
      v-if="isLoaded"
      :open="view.isModified.value"
      :label="menu.currentView.label"
      :canSave="canSaveView"
      :onSave="view.saveView"
      @discard="view.seed"
      @saveAsNew="createView"
    />
    <component
      :is="createComponent"
      v-if="createModal.show && createComponent"
      v-model="createModal.show"
      v-bind="script.create.props"
      :defaults="createModal.defaults"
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
      :total="response.total || 0"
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
import GenericListView from '@/components/ListViews/GenericListView.vue'
import GenericViewSaveBar from '@/components/ListViews/GenericViewSaveBar.vue'
import PhoneGenericList from '@/components/ListViews/phone/PhoneGenericList.vue'
import PhoneListHeader from '@/components/ListViews/phone/PhoneListHeader.vue'
import ViewModal from '@/components/Modals/ViewModal.vue'
import ViewBreadcrumbs from '@/components/ViewBreadcrumbs.vue'
import { createDocument } from '@/composables/document'
import { useGenericListView } from '@/composables/genericListView'
import { useListScript } from '@/data/listScript'
import { useGenericViewMenu } from '@/composables/genericViewMenu'
import { isPhone } from '@/composables/phone'
import InvalidPage from '@/pages/InvalidPage.vue'
import { getMeta } from '@/stores/meta'
import { usersStore } from '@/stores/users'
import { getDoctypeFromSlug, getDoctypeRoute } from '@/utils/doctypeRoutes'
import { getAllowedViews, getGroupedRows } from '@/utils/genericList'
import { getGroupByField } from '@/utils/genericListView'
import { rawComponent } from '@/utils/pageExtensions'
import { call, Dropdown, usePageMeta } from 'frappe-ui'
import { computed, reactive, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'

const props = defineProps({
  slug: { type: String, required: true },
})

const route = useRoute()
const router = useRouter()
const { isAdmin, isManager } = usersStore()

// the router-view is keyed by the path and the open view, so these are fixed
const doctype = getDoctypeFromSlug(props.slug)
const viewType = route.params.viewType || 'list'
const viewName = route.query.view || null
const meta = doctype ? getMeta(doctype) : null
const doctypeMeta = computed(() => meta?.doctypeMeta.value)
const fields = computed(() => doctypeMeta.value?.fields || [])

const view = useGenericListView({
  doctype,
  viewType,
  viewName,
  meta: doctypeMeta,
  route,
  router,
})
const { menu, viewModal, modalOptions, createView } = useGenericViewMenu({
  doctype,
  viewType,
  viewName,
  view,
  allowedViews: computed(() => getAllowedViews(fields.value)),
})

const listView = ref(null)
// the doctype's list controllers: header, columns, rowActions, bulkActions, create
const script = doctype ? useListScript(doctype, view.listModel) : {}
const phoneList = ref(null)
// old setupList actions come from whichever list view is mounted
const headerActions = computed(() => [
  ...((listView.value || phoneList.value)?.customListActions || []),
  ...(script.actions || []),
])
// the phone list's Select mode, which the header's ⋯ turns on
const selecting = ref(false)
const exportModal = reactive({ show: false, selection: [] })

// the filters and columns read the meta's fields, so seed the view after it loads
let started = false
watch(
  doctypeMeta,
  (value) => {
    if (!value || started) return
    started = true
    view.init()
  },
  { immediate: true },
)

usePageMeta(() => ({ title: `${__(doctype)} - ${menu.currentView.label}` }))

// the last response, of either view type: records or columns, totals, titles, permissions
const response = computed(() => view.resource.data || {})
const records = computed(() => response.value.records || [])
const permissions = computed(() => response.value.permissions || {})
const isLoaded = computed(() => !!view.resource.data)
// the view loads only after the meta, so a failed meta load shows here
const metaError = computed(() => meta?.meta.error)
const isNotPermitted = computed(() =>
  [view.resource.error, metaError.value].some(
    (error) => error?.exc_type === 'PermissionError',
  ),
)
const isFiltered = computed(() => !!Object.keys(view.filters.value).length)
const canSaveView = computed(
  () => !!view.savedView.value && (!view.savedView.value.public || isManager()),
)

const cellOptions = computed(() => ({
  linkTitles: response.value.link_titles || {},
  meta: doctypeMeta.value,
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
}

// a list script's `create` replaces Quick Entry: a function, or a dialog component
const createModal = reactive({ show: false, defaults: {} })
const createComponent = computed(() => rawComponent(script.create?.component))

function create(values = {}) {
  if (typeof script.create === 'function') return script.create(values)
  if (createComponent.value) {
    createModal.defaults = values
    createModal.show = true
    return
  }
  createDocument(doctype, values, null, (doc) => {
    if (doc?.name) router.push(getDoctypeRoute(doctype, doc.name))
  })
}

const headerOptions = computed(() =>
  isAdmin()
    ? [
        {
          label: __('Open in Desk'),
          icon: 'lucide-external-link',
          onClick: () => window.open(getDeskUrl(doctype), '_blank'),
        },
      ]
    : [],
)

function getDeskUrl(doctype) {
  return `/app/${doctype.toLowerCase().replace(/ /g, '-')}`
}
</script>
