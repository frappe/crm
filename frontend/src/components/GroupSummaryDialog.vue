<!-- The list's records counted by one or more fields, in a large dialog (a sheet on a phone).
     Its setup is the view's group_by_settings; it counts what the list's filters leave.
     On a phone the setup folds into one line above the table and opens in a second sheet.
     It is open while the URL hash is "#breakdown", so the link opens it and Back closes it. -->
<template>
  <SheetDialog
    v-model:open="breakdownOpen"
    :title="title"
    size="7xl"
    fullHeight
    :closeOnBack="false"
  >
    <div class="flex min-h-0 flex-col gap-5" :class="{ '!gap-3': isCompact }">
      <div v-if="isCompact" class="flex items-center gap-2">
        <span class="min-w-0 flex-1 truncate text-p-base text-ink-gray-5">
          {{ summary }}
        </span>
        <DropdownSheet v-if="moreOptions.length" :options="moreOptions">
          <Button
            variant="ghost"
            icon="lucide-ellipsis"
            :aria-label="__('More options')"
          />
        </DropdownSheet>
        <Button
          variant="ghost"
          icon="lucide-sliders-horizontal"
          :aria-label="__('Edit breakdown')"
          @click="setupOpen = true"
        />
        <BottomSheet v-model:open="setupOpen" :title="__('Edit breakdown')">
          <div class="px-4 pb-8">
            <GroupSummarySetup
              v-bind="setup"
              @update:settings="save"
              @clearFilters="emit('clearFilters')"
            />
          </div>
        </BottomSheet>
      </div>
      <GroupSummarySetup
        v-else
        v-bind="setup"
        @update:settings="save"
        @clearFilters="emit('clearFilters')"
      >
        <!-- computer: the ⋯ menu ends the setup line, after Totals -->
        <template v-if="moreOptions.length" #actions>
          <DropdownSheet :options="moreOptions" align="end">
            <Button
              variant="ghost"
              icon="lucide-ellipsis"
              :aria-label="__('More options')"
            />
          </DropdownSheet>
        </template>
      </GroupSummarySetup>
      <!-- full bleed, so the footer's line meets the dialog's edges; the rows keep the title's lane -->
      <div
        v-if="settings"
        class="-mx-4 flex h-[calc(90dvh-10rem)] flex-col [&>*]:!px-4 sm:-mx-6 sm:h-[calc(100dvh-16rem)] sm:[&>*]:!px-6"
      >
        <GroupSummaryTable
          :doctype="doctype"
          :settings="settings"
          :filters="filters"
          @update:settings="save"
          @rowClick="showGroup"
        />
      </div>
      <div v-else class="flex h-[60dvh] flex-col sm:h-[calc(100dvh-16rem)]">
        <EmptyState
          inline
          :name="doctype"
          icon="lucide-chart-bar"
          :title="__('Pick a field to group by')"
          :description="
            __(
              'See how many {0} fall under each value, with sums and averages.',
              [doctypeLabel.toLowerCase()],
            )
          "
        />
      </div>
    </div>
  </SheetDialog>
</template>

<script setup>
import SheetDialog from '@/components/SheetDialog.vue'
import DropdownSheet from '@/components/DropdownSheet.vue'
import GroupSummarySetup from '@/components/GroupSummarySetup.vue'
import GroupSummaryTable from '@/components/GroupSummaryTable.vue'
import EmptyState from '@/components/ListViews/EmptyState.vue'
import { breakdownOpen, closeBreakdown } from '@/composables/breakdown'
import { isPhone, useBackClose } from '@/composables/phone'
import { getDoctypeLabel } from '@/utils/doctypeRoutes'
import { postDownload } from '@/utils'
import {
  canExportGroups,
  getGroupFilters,
  getGroupSummaryExportParams,
  getGroupSummaryText,
  getGroupSummaryTitle,
} from '@/utils/groupSummary'
import {
  AGGREGATE_FUNCTIONS,
  findGroupByField,
} from '@framework/ui/components/GroupBy'
import { useDoctypeMeta } from '@framework/ui/composables/useDoctypeMeta'
import { BottomSheet } from 'frappe-ui'
import { computed, ref } from 'vue'

const props = defineProps({
  doctype: { type: String, required: true },
  /** The view's grouping, or null before one is picked. */
  settings: { type: Object, default: null },
  /** The list's current filters, with @me resolved. */
  filters: { type: Object, default: () => ({}) },
  /** How many of those filters the user set, for the note above the table. */
  filterCount: { type: Number, default: 0 },
  /** Whether the note offers a × that emits clearFilters; a linked record's filters can't be cleared here. */
  canClearFilters: { type: Boolean, default: false },
  exclude: { type: Array, default: () => [] },
  /** Whether the user may export the list, as its ⋯ Export is shown. */
  canExport: { type: Boolean, default: false },
})

// filter: the list filters for a clicked group row; clearFilters: drop the list's own filters
const emit = defineEmits(['update:settings', 'filter', 'clearFilters'])

const { meta } = useDoctypeMeta(() => props.doctype)
const doctypeLabel = computed(() => getDoctypeLabel(props.doctype))

const fieldLabel = (fieldname) =>
  __(findGroupByField(meta.value?.fields || [], fieldname)?.label || fieldname)

const title = computed(() =>
  getGroupSummaryTitle(
    doctypeLabel.value,
    (props.settings?.fields || []).map(fieldLabel),
  ),
)

// with nothing grouped yet, a phone shows the setup inline, as the next step
const isCompact = computed(() => isPhone.value && Boolean(props.settings))
const setupOpen = ref(false)

useBackClose(
  () => isCompact.value && setupOpen.value,
  () => (setupOpen.value = false),
)

// "Status · Count, Sum of Deal Value", named as the table's columns are
const summary = computed(() =>
  getGroupSummaryText(
    props.settings.fields.map(fieldLabel),
    (props.settings.aggregates || []).map((aggregate) => {
      if (aggregate.function === 'count') return __('Count')
      const fn = AGGREGATE_FUNCTIONS.find((f) => f.value === aggregate.function)
      return __('{0} of {1}', [
        __(fn?.label || aggregate.function),
        fieldLabel(aggregate.fieldname),
      ])
    }),
  ),
)

const setup = computed(() => ({
  doctype: props.doctype,
  settings: props.settings,
  exclude: props.exclude,
  note: filterNote.value,
  canClearFilters: props.canClearFilters,
}))

const save = (settings) => emit('update:settings', settings)

// a group row opens the list narrowed to that group; the list writes its
// filters once the URL has left "#breakdown", so the hash does not come back
async function showGroup(row) {
  const filters = getGroupFilters(props.settings.fields, row)
  await closeBreakdown()
  emit('filter', filters)
}

const showExport = computed(
  () => props.canExport && canExportGroups(props.settings),
)

// the ⋯ menu; Export downloads the groups as the table shows them
const moreOptions = computed(() =>
  showExport.value
    ? [{ label: __('Export'), icon: 'lucide-download', submenu: exportOptions }]
    : [],
)

const exportOptions = [
  { fileType: 'Excel', label: __('Excel') },
  { fileType: 'CSV', label: __('CSV') },
].map(({ fileType, label }) => ({
  label,
  icon: 'lucide-file-spreadsheet',
  onClick: () =>
    postDownload(
      'frappe.desk.reportview.export_query',
      getGroupSummaryExportParams({
        doctype: props.doctype,
        title: title.value,
        settings: props.settings,
        filters: props.filters,
        fileType,
      }),
    ),
}))

const filterNote = computed(() => {
  if (!props.filterCount)
    return __('All {0}, no list filters', [doctypeLabel.value.toLowerCase()])
  if (props.filterCount === 1) return __('1 filter from the list')
  return __('{0} filters from the list', [props.filterCount])
})
</script>
