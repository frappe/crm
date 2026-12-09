<template>
  <Dialog
    v-model:open="show"
    :title="__('Export')"
    :actions="[
      { label: __('Download'), variant: 'solid', onClick: () => download() },
    ]"
  >
    <template #default>
      <FormControl
        v-model="fileType"
        variant="outline"
        type="select"
        :label="__('Export Type')"
        :options="[
          { label: __('Excel'), value: 'Excel' },
          { label: __('CSV'), value: 'CSV' },
        ]"
      />
      <div class="mt-3">
        <FormControl
          v-if="selection.length"
          v-model="exportAll"
          type="checkbox"
          :label="
            __('Export all {0} record(s), not only the selected', [totalLabel])
          "
        />
        <FormControl
          v-else
          v-model="exportAll"
          type="checkbox"
          :label="__('Export all {0} record(s)', [totalLabel])"
        />
      </div>
    </template>
  </Dialog>
</template>

<script setup>
import { sessionStore } from '@/stores/session'
import { exportList, resolveCurrentUser } from '@/utils/genericListView'
import { Dialog, FormControl } from 'frappe-ui'
import { computed, ref, watch } from 'vue'

// Downloads the list as desk's report view exports it: the shown columns,
// the filters and sort, the selected rows or a page or every record.
const props = defineProps({
  doctype: { type: String, required: true },
  filters: { type: Object, default: () => ({}) },
  columns: { type: Array, default: () => [] },
  orderBy: { type: String, default: '' },
  pageLength: { type: Number, default: 20 },
  total: { type: Number, default: 0 },
  // the total stopped counting at `total`; more records may match
  totalCapped: { type: Boolean, default: false },
  selection: { type: Array, default: () => [] },
})

const show = defineModel({ type: Boolean })
const totalLabel = computed(() =>
  props.totalCapped ? `${props.total}+` : props.total,
)
const { user } = sessionStore()
const fileType = ref('Excel')
const exportAll = ref(false)

watch(show, (open) => open && (exportAll.value = false))

function download() {
  exportList({
    doctype: props.doctype,
    fileType: fileType.value,
    columns: props.columns,
    filters: resolveCurrentUser(props.filters, user),
    orderBy: props.orderBy,
    // 0 exports every record, as a capped total would cut the file short
    pageLength: exportAll.value
      ? props.totalCapped
        ? 0
        : props.total
      : props.pageLength,
    selection: exportAll.value ? [] : props.selection,
  })
  show.value = false
}
</script>
