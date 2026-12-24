<!-- The table while the first rows load, as desk v2 draws it: skeleton checkboxes,
     the column labels (or skeleton labels until the columns are known) and bars. -->
<template>
  <div class="min-h-0 flex-1 overflow-hidden" aria-busy="true">
    <FrappeList
      divider="inset"
      :columns="tracks"
      :rowHeight="40"
      :style="{ '--list-row-padding-x': ROW_PADDING_X, paddingInline }"
      class="flex w-max min-w-full flex-col"
    >
      <ListHeader class="bg-surface-base">
        <div class="flex items-center ps-[calc(0.5rem+1px)]">
          <Skeleton class="h-3.5 w-3.5 rounded-1" />
        </div>
        <template v-if="columns.length">
          <div
            v-for="column in columns"
            :key="column.fieldname"
            class="flex min-w-0"
            :class="column.align === 'right' ? 'justify-end' : ''"
          >
            <ListHeaderCell class="min-w-0">{{ column.label }}</ListHeaderCell>
          </div>
        </template>
        <template v-else>
          <div
            v-for="column in shownColumns"
            :key="column.fieldname"
            class="flex min-w-0 items-center"
          >
            <Skeleton class="h-2.5 w-16 rounded-1" />
          </div>
        </template>
      </ListHeader>
      <ListRow v-for="index in ROW_COUNT" :key="index">
        <ListCell class="ps-[calc(0.5rem+1px)]">
          <Skeleton class="h-3.5 w-3.5 rounded-1" />
        </ListCell>
        <ListCell v-for="column in shownColumns" :key="column.fieldname">
          <Skeleton
            v-if="column.fieldname !== FILLER_FIELD"
            class="h-3 w-full rounded-1"
          />
        </ListCell>
      </ListRow>
    </FrappeList>
  </div>
</template>

<script setup>
import { FILLER_FIELD } from '@/utils/pageExtensions'
import { columnTracks } from '@framework/ui/experimental/List'
import { Skeleton } from 'frappe-ui'
import {
  List as FrappeList,
  ListCell,
  ListHeader,
  ListHeaderCell,
  ListRow,
} from 'frappe-ui/list'
import { computed } from 'vue'

const props = defineProps({
  // the shared List's columns; none until the view's columns are known
  columns: { type: Array, default: () => [] },
  gutter: { type: String, default: '' },
})

// the shared List's own inset, row and column counts
const ROW_PADDING_X = '0.5rem'
const ROW_COUNT = 10
const COLUMN_COUNT = 4

const paddingInline = computed(() =>
  props.gutter ? `calc(${props.gutter} - ${ROW_PADDING_X})` : undefined,
)

const shownColumns = computed(() => {
  if (props.columns.length) return props.columns
  return Array.from({ length: COLUMN_COUNT }, (_, index) => ({
    fieldname: `skeleton-${index}`,
  }))
})

const tracks = computed(() => columnTracks(shownColumns.value, {}))
</script>

<style scoped>
:deep([data-slot='list-header-border']) {
  grid-column: 2 / -1;
}

:deep([data-slot='list-row']),
:deep([data-slot='list-header']) {
  padding-inline-start: 0;
}
</style>
