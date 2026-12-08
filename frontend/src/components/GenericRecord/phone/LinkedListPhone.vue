<!-- A phone record's linkedList tab: the records that link here as the list page's phone rows. Its New and Add existing are the + at the end of the tab row (LinkedListActions). -->
<template>
  <div
    v-if="!linkedList.resource.data && linkedList.resource.loading"
    class="grid place-items-center py-10"
  >
    <LoadingIndicator class="size-5 text-ink-gray-5" />
  </div>
  <div v-else class="flex flex-1 flex-col pb-10">
    <EmptyState
      v-if="!records.length"
      inline
      :name="plural"
      :title="__('No {0} yet', [plural])"
      :description="__('{0} linked to this record show up here.', [plural])"
      :icon="icon"
    />
    <div
      v-else
      class="flex flex-col divide-y divide-outline-gray-1 border-b border-outline-gray-1"
    >
      <!-- a record with no page to open is a plain row -->
      <component
        :is="rowLink(row).to ? RouterLink : 'div'"
        v-for="row in records"
        :key="row.name"
        v-bind="rowLink(row)"
        class="flex min-h-15 items-center gap-3 px-4 py-2.5 hover:bg-surface-gray-1"
      >
        <!-- the link column always names this record, so the line leaves it out -->
        <PhoneListRow
          :row="row"
          :parts="parts"
          :cellOptions="cellOptions"
          :groupByField="fieldname"
        />
      </component>
    </div>
    <button
      v-if="records.length < (response.total || 0)"
      type="button"
      class="flex h-12 items-center justify-center border-b border-outline-gray-1 text-base text-ink-gray-6 hover:bg-surface-gray-1"
      @click="linkedList.loadMore()"
    >
      {{ __('Load more') }}
    </button>
  </div>
</template>

<script setup>
import EmptyState from '@/components/ListViews/EmptyState.vue'
import PhoneListRow from '@/components/ListViews/phone/PhoneListRow.vue'
import { getMeta } from '@/stores/meta'
import { getDoctypeRoute } from '@/utils/doctypeRoutes'
import { getPhoneRowParts } from '@/utils/genericListPhone'
import { LoadingIndicator } from 'frappe-ui'
import { computed } from 'vue'
import { RouterLink } from 'vue-router'

// the desktop LinkedListTab's props, and LinkedListActions' addExisting
const props = defineProps({
  doctype: { type: String, required: true },
  fieldname: { type: String, required: true },
  label: { type: String, default: '' },
  value: { type: String, required: true },
  addExisting: { type: Boolean, default: false },
  icon: { type: String, default: 'lucide-list' },
  tabLabel: { type: String, default: '' },
  /** The page's linked list for this tab, from useLinkedLists. */
  linkedList: { type: Object, required: true },
})

const meta = getMeta(props.doctype)
const plural = computed(() =>
  __(props.tabLabel || props.label || props.doctype),
)
const response = computed(() => props.linkedList.resource.data || {})
const records = computed(() => response.value.records || [])
// the link field names this record, so a row titled by it is titled by its name
const parts = computed(() => {
  const rowParts = getPhoneRowParts(
    response.value.columns || [],
    meta.doctypeMeta.value,
  )
  if (rowParts.titleKey !== props.fieldname) return rowParts
  return { ...rowParts, titleKey: 'name' }
})
const cellOptions = computed(() => ({
  linkTitles: response.value.link_titles || {},
  meta: meta.doctypeMeta.value,
  formatters: {
    Currency: meta.getFormattedCurrency,
    Float: meta.getFormattedFloat,
    Percent: meta.getFormattedPercent,
  },
}))

function rowLink(row) {
  const route = getDoctypeRoute(props.doctype, row.name)
  return route ? { to: route } : {}
}
</script>
