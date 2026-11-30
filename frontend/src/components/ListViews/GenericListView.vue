<template>
  <ListView
    :columns="columns"
    :rows="rows"
    :options="{
      getRowRoute: (row) => getDoctypeRoute(doctype, row.name),
      selectable: true,
      showTooltip: false,
      resizeColumn: true,
    }"
    row-key="name"
    @update:selections="(selections) => emit('selectionsChanged', selections)"
  >
    <ListHeader
      class="mx-3 sm:mx-5"
      @columnWidthUpdated="emit('columnWidthUpdated')"
    >
      <ListHeaderItem
        v-for="column in columns"
        :key="column.key"
        :item="column"
        @columnWidthUpdated="(e) => onColumnWidthUpdated(e, column)"
      >
        <Button
          v-if="column.key == '_liked_by'"
          variant="ghost"
          class="!h-4"
          :aria-label="__('Show liked')"
          @click="() => emit('applyLikeFilter')"
        >
          <HeartIcon
            class="h-4 w-4"
            :class="isLikeFilterApplied ? 'fill-red-500 text-red-500' : ''"
          />
        </Button>
      </ListHeaderItem>
    </ListHeader>
    <ListRows
      v-slot="{ idx, column, row }"
      class="mx-3 sm:mx-5"
      :rows="rows"
      :doctype="doctype"
    >
      <ListRowItem
        :item="row[column.key]"
        :align="column.align"
        class="overflow-hidden"
      >
        <GenericCell
          :column="column"
          :record="row"
          :options="cellOptions"
          @filter="({ event, value }) => applyFilter(event, idx, column, value)"
          @like="(data) => emit('likeDoc', data)"
        />
      </ListRowItem>
    </ListRows>
    <ListSelectBanner>
      <template #actions="{ selections, unselectAll }">
        <Dropdown :options="bulkActions.bulkActions(selections, unselectAll)">
          <Button icon="lucide-more-horizontal" variant="ghost" />
        </Dropdown>
      </template>
    </ListSelectBanner>
  </ListView>
  <ListFooter
    v-model="pageLengthCount"
    class="border-t px-3 py-2 sm:px-5"
    :options="{ rowCount: options.rowCount, totalCount: options.totalCount }"
    @loadMore="emit('loadMore')"
  />
  <ListBulkActions
    ref="bulkActions"
    v-model="list"
    :doctype="doctype"
    :options="getBulkActionOptions(list.data?.permissions)"
    @export="emit('export')"
  />
</template>

<script setup>
import HeartIcon from '@/components/Icons/HeartIcon.vue'
import GenericCell from '@/components/ListViews/GenericCell.vue'
import ListBulkActions from '@/components/ListBulkActions.vue'
import ListRows from '@/components/ListViews/ListRows.vue'
import { getDoctypeRoute } from '@/utils/doctypeRoutes'
import { getBulkActionOptions } from '@/utils/genericList'
import { Dropdown } from 'frappe-ui'
import {
  ListView,
  ListHeader,
  ListHeaderItem,
  ListSelectBanner,
  ListRowItem,
  ListFooter,
} from 'frappe-ui/experimental'
import { computed, ref, watch } from 'vue'

const props = defineProps({
  doctype: { type: String, required: true },
  rows: { type: Array, required: true },
  columns: { type: Array, required: true },
  cellOptions: { type: Object, default: () => ({}) },
  options: {
    type: Object,
    default: () => ({ totalCount: 0, rowCount: 0 }),
  },
})

const emit = defineEmits([
  'loadMore',
  'updatePageCount',
  'columnWidthUpdated',
  'applyFilter',
  'applyLikeFilter',
  'likeDoc',
  'selectionsChanged',
  'export',
])

const pageLengthCount = defineModel({ type: Number })
const list = defineModel('list', { type: Object })

const bulkActions = ref(null)

const isLikeFilterApplied = computed(
  () => !!list.value.params?.filters?._liked_by,
)

// ViewControls reads the clicked value from `item`, and skips the first column
function applyFilter(event, idx, column, value) {
  emit('applyFilter', {
    event,
    idx,
    column,
    item: value ?? '',
    firstColumn: props.columns[0],
  })
}

function onColumnWidthUpdated({ width, save }, column) {
  column.width = width
  if (save) emit('columnWidthUpdated', column)
}

watch(pageLengthCount, (value, oldValue) => {
  if (value === oldValue) return
  emit('updatePageCount', value)
})

defineExpose({
  customListActions: computed(() => bulkActions.value?.customListActions),
})
</script>
