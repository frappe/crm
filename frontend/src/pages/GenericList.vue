<template>
  <InvalidPage v-if="!doctype" />
  <template v-else>
    <LayoutHeader>
      <template #left-header>
        <ViewBreadcrumbs
          v-model="viewControls"
          :label="__(doctype)"
          :route="getDoctypeRoute(doctype)"
        />
      </template>
      <template #right-header>
        <CustomActions
          v-if="listView?.customListActions"
          :actions="listView.customListActions"
        />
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
    <!-- the view switcher reads allowedViews once, so wait for the meta -->
    <div v-if="doctypeMeta" v-show="!isNotPermitted" class="contents">
      <ViewControls
        ref="viewControls"
        v-model="list"
        v-model:loadMore="loadMore"
        v-model:resizeColumn="triggerResize"
        v-model:updatedPageCount="updatedPageCount"
        :doctype="doctype"
        :options="{ allowedViews: getAllowedViews(fields), generic: true }"
      />
    </div>
    <template v-if="list.data && !isNotPermitted">
      <SplitFieldPicker
        v-if="needsSplitField"
        :doctype="doctype"
        :fields="fields"
        :viewLabel="viewType === 'kanban' ? __('Kanban') : __('Group By')"
        @pick="pickSplitField"
      />
      <KanbanView
        v-else-if="viewType === 'kanban'"
        v-model="list"
        :options="{
          getRoute: (record) => getDoctypeRoute(doctype, record.name),
          onNewClick: (column) =>
            create({ [list.data.column_field]: column.column.name }),
          getColumnLabel: (name) => getColumnLabel(name),
        }"
        @update="(data) => viewControls.updateKanbanSettings(data)"
        @loadMore="(column) => viewControls.loadMoreKanban(column)"
      >
        <template #title="{ fields: record, titleField }">
          <div class="truncate text-base text-ink-gray-9">
            {{ record[titleField] || record.name }}
          </div>
        </template>
        <template #fields="{ fields: record, fieldName }">
          <GenericCell
            v-if="cardColumn(fieldName)"
            :column="cardColumn(fieldName)"
            :record="record"
            :options="cellOptions"
          />
        </template>
        <template #actions="{ itemName }">
          <div
            class="flex items-center justify-between gap-2 text-sm text-ink-gray-5"
          >
            <span class="truncate">{{ itemName }}</span>
          </div>
        </template>
      </KanbanView>
      <GenericListView
        v-else-if="rows.length"
        ref="listView"
        v-model="list.data.page_length_count"
        v-model:list="list"
        :doctype="doctype"
        :rows="list.data.view_type === 'group_by' ? [] : rows"
        :groups="list.data.view_type === 'group_by' ? rows : null"
        :loading="list.loading"
        :cellOptions="cellOptions"
        :options="{
          rowCount: list.data.row_count,
          totalCount: list.data.total_count,
        }"
        @loadMore="() => loadMore++"
        @columnWidthUpdated="() => triggerResize++"
        @updatePageCount="(count) => (updatedPageCount = count)"
        @applyFilter="(data) => viewControls.applyFilter(data)"
        @sort="(orderBy) => viewControls.updateSort(orderBy)"
        @likeDoc="(data) => viewControls.likeDoc(data)"
        @selectionsChanged="
          (selections) => viewControls.updateSelections(selections)
        "
        @export="() => viewControls.openExportDialog()"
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
  </template>
</template>

<script setup>
import CustomActions from '@/components/CustomActions.vue'
import KanbanView from '@/components/Kanban/KanbanView.vue'
import SplitFieldPicker from '@/components/Kanban/SplitFieldPicker.vue'
import LayoutHeader from '@/components/LayoutHeader.vue'
import EmptyState from '@/components/ListViews/EmptyState.vue'
import ErrorPage from '@/components/ErrorPage.vue'
import GenericCell from '@/components/ListViews/GenericCell.vue'
import GenericListView from '@/components/ListViews/GenericListView.vue'
import ViewBreadcrumbs from '@/components/ViewBreadcrumbs.vue'
import ViewControls from '@/components/ViewControls.vue'
import InvalidPage from '@/pages/InvalidPage.vue'
import { createDocument } from '@/composables/document'
import { getMeta } from '@/stores/meta'
import { usersStore } from '@/stores/users'
import { getDoctypeFromSlug, getDoctypeRoute } from '@/utils/doctypeRoutes'
import {
  getAllowedViews,
  getGroupedRows,
  getLinkTitle,
} from '@/utils/genericList'
import { Dropdown } from 'frappe-ui'
import { computed, ref } from 'vue'
import { useRoute, useRouter } from 'vue-router'

const props = defineProps({
  slug: { type: String, required: true },
})

const route = useRoute()
const router = useRouter()
const { isAdmin } = usersStore()

// the router-view is keyed by URL, so the doctype is fixed for this page
const doctype = getDoctypeFromSlug(props.slug)
const meta = doctype ? getMeta(doctype) : null
const doctypeMeta = computed(() => meta?.doctypeMeta.value)
const fields = computed(() => doctypeMeta.value?.fields || [])

// list data is loaded in the ViewControls component
const list = ref({})
const loadMore = ref(1)
const triggerResize = ref(1)
const updatedPageCount = ref(20)
const viewControls = ref(null)
const listView = ref(null)

const viewType = computed(() => route.params.viewType || 'list')
const permissions = computed(() => list.value.data?.permissions || {})
const isNotPermitted = computed(
  () => list.value.error?.exc_type === 'PermissionError',
)
const isFiltered = computed(
  () => !!Object.keys(list.value.params?.filters || {}).length,
)

const cellOptions = computed(() => ({
  linkTitles: list.value.data?.link_titles || {},
  meta: doctypeMeta.value,
  formatters: {
    Currency: meta.getFormattedCurrency,
    Float: meta.getFormattedFloat,
    Percent: meta.getFormattedPercent,
  },
}))

// records, or for a Group by view the groups of records
const rows = computed(() => {
  const data = list.value.data
  if (!data?.data || !['list', 'group_by'].includes(data.view_type)) return []
  if (data.view_type !== 'group_by') return data.data
  if (!data.group_by_field?.fieldname) return []
  return getGroupedRows(data.data, data.group_by_field, {
    fields: fields.value,
    linkTitles: data.link_titles,
  })
})

// with no Select field the server picks none, and the user picks a Select or Link
const needsSplitField = computed(() => {
  const data = list.value.data
  if (viewType.value === 'kanban') return !data.column_field
  return viewType.value === 'group_by' && !data.group_by_field
})

function pickSplitField(fieldname) {
  if (viewType.value === 'kanban') {
    viewControls.value.updateKanbanSettings({ column_field: fieldname })
  } else {
    viewControls.value.updateGroupBy(fieldname)
  }
}

function cardColumn(fieldname) {
  const field = fields.value.find((f) => f.fieldname === fieldname)
  if (!field) return fieldname === 'name' ? null : { key: fieldname }
  return { key: fieldname, type: field.fieldtype, options: field.options }
}

function getColumnLabel(name) {
  const field = fields.value.find(
    (f) => f.fieldname === list.value.data?.column_field,
  )
  if (field?.fieldtype !== 'Link') return name
  return getLinkTitle(field.options, name, list.value.data?.link_titles)
}

function create(values = {}) {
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
