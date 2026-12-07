<!-- The Summary view's body on a computer: the sentence that sets it up, Filter and the order, then the table, or why it is empty. -->
<template>
  <div class="flex items-start justify-between gap-2 px-5 pb-2 pt-3">
    <SummarySentence :summary="summary" />
    <div class="flex shrink-0 items-center gap-2">
      <Filter v-model="conditions" :doctype="summary.doctype" />
      <Dropdown v-if="setup" :options="orderOptions">
        <template #default="{ open }">
          <Button
            :label="orderLabel"
            iconLeft="lucide-arrow-up-down"
            :iconRight="open ? 'lucide-chevron-up' : 'lucide-chevron-down'"
          />
        </template>
      </Dropdown>
    </div>
  </div>
  <EmptyState
    v-if="isEmpty"
    :name="summary.doctype"
    icon="sigma"
    inline
    :title="emptyTitle"
    :description="emptyDescription"
  >
    <template v-if="isFiltered" #actions>
      <Button
        :label="__('Clear filters')"
        iconLeft="lucide-x"
        @click="conditions = []"
      />
    </template>
  </EmptyState>
  <template v-else>
    <SummaryTable :summary="summary" :loading="loading" />
    <p
      v-if="convertedNote && !loading"
      class="shrink-0 border-t border-outline-gray-1 px-5 py-2.5 text-p-sm text-ink-gray-5"
    >
      {{ convertedNote }}
    </p>
  </template>
</template>

<script setup>
import EmptyState from '@/components/ListViews/EmptyState.vue'
import SummarySentence from '@/components/SummaryView/SummarySentence.vue'
import SummaryTable from '@/components/SummaryView/SummaryTable.vue'
import { Filter } from '@framework/ui/components/Filter'
import { Dropdown } from 'frappe-ui'

const props = defineProps({
  // useGenericListView's answer
  view: { type: Object, required: true },
  // useSummaryView's answer
  summary: { type: Object, required: true },
})

const { conditions } = props.view
const {
  setup,
  orderLabel,
  orderOptions,
  loading,
  isEmpty,
  isFiltered,
  emptyTitle,
  emptyDescription,
  convertedNote,
} = props.summary
</script>
