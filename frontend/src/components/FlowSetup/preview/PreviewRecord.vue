<!-- A sample lead or deal's page, from CRM's record page parts: its header with the status, RecordTabBar, and Activity (RecordTimeline) or Details (the field kit's FormLayout). The status menu or one Details field is held open on the draft; its list renders in the scene, which the preview window keeps inert. -->
<template>
  <div ref="root" class="relative flex h-full flex-col">
    <SetupPreviewHeader>
      <template #left>
        <ViewBreadcrumbs :label="record.list()" :route="{ name: record.route }">
          <span
            class="min-w-0 truncate px-1 py-1 text-lg-medium text-ink-gray-9"
          >
            {{ record.title }}
          </span>
        </ViewBreadcrumbs>
      </template>
      <template #right>
        <!-- RecordStatus's button; its menu is the Combobox's list, as a Dropdown's modal menu would lock the chat. The listener keeps `open` controlled, so a click in the chat does not close it. -->
        <Combobox
          :modelValue="current?.value"
          :options="statusOptions"
          :open="open === 'status'"
          @update:open="() => {}"
          trigger="button"
          hideSearch
          align="end"
        >
          <template #trigger>
            <Button
              :label="current?.label"
              iconRight="lucide-chevron-down"
              tabindex="-1"
            >
              <template v-if="current" #prefix>
                <IndicatorIcon v-bind="getStatusDotProps(current.color)" />
              </template>
            </Button>
          </template>
        </Combobox>
      </template>
    </SetupPreviewHeader>
    <!-- RecordPage's Tabs: the shown panel fills the rest of the page -->
    <Tabs
      :modelValue="tab"
      as="div"
      class="flex min-h-0 flex-1 flex-col overflow-hidden [&>[role='tabpanel']:not([hidden])]:flex [&>[role='tabpanel']:not([hidden])]:grow [&>[data-slot=tab-panel]]:min-h-0 [&>[data-slot=tab-panel]]:flex-col"
    >
      <RecordTabBar :tabs="tabs" :activeTab="tab" />
      <TabPanel value="activity">
        <RecordTimeline
          :doctype="record.doctype"
          name="preview"
          :activities="activities"
        />
      </TabPanel>
      <TabPanel value="details">
        <FormLayout
          :doc="values"
          :layout="layout"
          :doctype="record.doctype"
          :class="FLAT_FORM_CLASS"
        />
      </TabPanel>
    </Tabs>
    <!-- the open list renders here, inside the scaled scene -->
    <div ref="portal" class="absolute inset-0 pointer-events-none" />
  </div>
</template>

<script setup>
import PreviewOpenLink from './PreviewOpenLink.vue'
import {
  RECORDS,
  getDetailsLayout,
  getPickedValues,
  getPreviewTabs,
} from './previewRecord'
import RecordTabBar from '@/components/GenericRecord/RecordTabBar.vue'
import RecordTimeline from '@/components/GenericRecord/RecordTimeline.vue'
import SetupPreviewHeader from '@/components/Setup/SetupPreviewHeader.vue'
import IndicatorIcon from '@/components/Icons/IndicatorIcon.vue'
import ViewBreadcrumbs from '@/components/ViewBreadcrumbs.vue'
import { usersStore } from '@/stores/users'
import { getStatusDotProps, getStatusIcon } from '@/composables/useRecordStatus'
import { FLAT_FORM_CLASS } from '@/fieldKit/formLayout'
import { CommitKey, FormLayout, NO_COMMIT } from '@framework/ui/FormLayout'
import {
  Button,
  Combobox,
  TabPanel,
  Tabs,
  providePortalTarget,
} from 'frappe-ui'
import { computed, provide, ref } from 'vue'

const props = defineProps({
  /** RECORDS' key: lead or deal. */
  record: { type: String, required: true },
  /** What is held open: 'status' (the header's menu) or a Details field's name. */
  open: { type: String, required: true },
  /** The record's statuses, first one current: `{ label, color }`. */
  statuses: { type: Array, required: true },
  /** The open field's rows: `{ label }`. */
  choices: { type: Array, default: () => [] },
})

const portal = ref(null)
providePortalTarget(portal)
// a sample record: nothing scripts it, and nothing is saved
provide(CommitKey, NO_COMMIT)

const record = computed(() => RECORDS[props.record])
const tabs = getPreviewTabs()
const tab = computed(() => (props.open === 'status' ? 'activity' : 'details'))

const statusOptions = computed(() =>
  props.statuses.map((status) => ({
    label: status.label,
    value: status.label,
    icon: getStatusIcon(status.color),
  })),
)
const current = computed(() => {
  const first = props.statuses[0]
  return first && { ...first, value: first.label }
})

const layout = computed(() =>
  getDetailsLayout(record.value, {
    open: props.open,
    control: PreviewOpenLink,
    choices: props.choices,
  }),
)
const values = computed(() =>
  getPickedValues(record.value, { open: props.open, choices: props.choices }),
)

// the timeline's first row, as crm/api/activity/activities.py words it
const { getUser } = usersStore()
const activities = computed(() => [
  {
    type: 'preview',
    timestamp: new Date().toISOString(),
    author: { fullname: getUser()?.full_name },
    data: { text: record.value.created() },
  },
])
</script>
