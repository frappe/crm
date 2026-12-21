<!-- The Inbox details panel's sections, as the record side panel draws them (RecordPanelSections), in the Inbox Panel layout's order: its field sections (which save on change) and its built-in blocks, the SLA rows, the deal's Contacts or the lead's person, the record's open Tasks, and a deal's other open deals at its organization. The desktop panel and the phone's Details sheet both draw it. -->
<template>
  <div
    v-if="!sections.data || !areScriptsReady"
    class="flex flex-col gap-3 px-4 py-3"
  >
    <Skeleton v-for="i in 5" :key="i" class="h-6 w-full rounded" />
  </div>
  <RecordPanelSections
    v-else
    :doctype="record.doctype"
    :name="record.name"
    :sections="panelSections"
    :getScriptProps="getProps"
    :editButton="canEditFields()"
    part="Inbox Panel"
    @reload="sections.reload()"
  />
</template>

<script setup>
import DealContactsSection from '@/components/Contacts/DealContactsSection.vue'
import { RECORD_MENU } from '@/components/ContextMenu/recordMenu'
import { useLayoutSaved } from '@/components/CustomizeDialog/customizeDialog'
import { OPEN_CUSTOMIZE_DIALOG } from '@/components/CustomizeDialog/keys'
import RecordPanelSections from '@/components/GenericRecord/RecordPanelSections.vue'
import InboxLeadPerson from '@/components/Inbox/InboxLeadPerson.vue'
import InboxOtherDeals from '@/components/Inbox/InboxOtherDeals.vue'
import InboxPanelList from '@/components/Inbox/InboxPanelList.vue'
import TaskStatusIcon from '@/components/Icons/TaskStatusIcon.vue'
import SLASection from '@/components/SLASection.vue'
import {
  getInboxPanelSections,
  openInboxPanelCustomize,
  useCanEditInboxFields,
} from '@/composables/inboxDetails'
import { useScriptsReady } from '@/composables/useScriptsReady'
import { useDocument } from '@/data/document'
import { useLinkTitles } from '@/data/linkTitles'
import { hasCreatePermission } from '@/data/permission'
import {
  getRecordTasks,
  isRecordTimelineLoaded,
  openActivityForm,
} from '@/data/recordActivities'
import { applyScriptToFieldSections } from '@/utils/fieldsBlock'
import { isFieldSection } from '@/utils/pageExtensions'
import { openRecordDialog } from '@/utils/recordDialogOpen'
import { formatTaskDue, isTaskOverdue } from '@/utils/task'
import { Skeleton } from 'frappe-ui'
import { computed, markRaw, provide } from 'vue'
import { useRouter } from 'vue-router'

const props = defineProps({
  /** The item's record, `{ doctype, name }`: a lead or a deal. */
  record: { type: Object, required: true },
})

const router = useRouter()
const isDeal = props.record.doctype === 'CRM Deal'
const { document, hasNoScripts } = useDocument(
  props.record.doctype,
  props.record.name,
)
// the scripts may hide field sections, so they draw once the scripts ran, as on the record page
const areScriptsReady = useScriptsReady(document, hasNoScripts)
const doc = computed(() => document.doc || {})
const linkTitles = useLinkTitles(props.record.doctype, props.record.name)

const sections = getInboxPanelSections(props.record.doctype)
// a part of this doctype saved in the Customize dialog: Side Panel too, as the
// Inbox Panel falls back to it
useLayoutSaved().on(
  ({ doctype, part }) =>
    doctype === props.record.doctype &&
    part.type !== 'Grid Row' &&
    sections.reload(),
)

// a manager's pencil and right-click Edit items open the Customize dialog on the Inbox Panel
const canEditFields = useCanEditInboxFields()
const openCustomize = (part, selection = null) =>
  openInboxPanelCustomize(props.record, document.doc, selection)
provide(OPEN_CUSTOMIZE_DIALOG, openCustomize)
provide(RECORD_MENU, {
  arrangeItem: () => null,
  editItem: (label, part, selection) =>
    canEditFields()
      ? {
          label,
          icon: 'lucide-square-pen',
          onClick: () => openCustomize(part, selection),
        }
      : null,
  isOn: () => true,
})

function saveField(fieldname, value) {
  document.doc[fieldname] = value
  document.save.submit()
}

// the Inbox Panel layout's sections in their stored order: field sections and
// built-in blocks; a hidden block is left out, a hidden field section is drawn
// hidden by RecordPanelSections
const panelSections = computed(() =>
  (sections.data || [])
    .map((section) =>
      section.block
        ? !section.hidden && blocks[section.name]?.()
        : shownFieldSections.value.get(section.name),
    )
    .filter(Boolean),
)

// each built-in block's section, or nothing while it has nothing to show
const blocks = {
  sla: () =>
    doc.value.sla_status && {
      name: 'sla',
      label: '',
      rows: true,
      component: markRaw(SLASection),
      props: { modelValue: doc.value, onUpdateField: saveField },
    },
  contacts_section: () => ({
    name: 'contacts_section',
    label: '',
    component: markRaw(DealContactsSection),
  }),
  person: () => ({
    name: 'person',
    label: '',
    rows: true,
    component: markRaw(InboxLeadPerson),
  }),
  tasks: () => tasksSection.value,
  other_deals: () =>
    doc.value.organization && {
      name: 'other_deals',
      label: '',
      component: markRaw(InboxOtherDeals),
      props: {
        organization: doc.value.organization,
        organizationTitle:
          linkTitles.data?.[`CRM Organization::${doc.value.organization}`] ||
          doc.value.organization,
      },
    },
}

// the layout's field sections with the record's scripts' panel sections
// applied, as the record page's side panel applies them: record.js shows
// Lost Reason only on a lost record, a site script may hide or collapse them
const fieldSections = computed(() =>
  applyScriptToFieldSections(
    (sections.data || []).filter(isFieldSection),
    document.panelSections,
  ),
)
const shownFieldSections = computed(
  () => new Map(fieldSections.value.map((section) => [section.name, section])),
)

// the record's open tasks, the soonest due first, from the pane's timeline
const CLOSED_TASKS = ['Done', 'Canceled']
const openTasks = computed(() =>
  getRecordTasks(props.record.doctype, props.record.name)
    .filter((task) => !CLOSED_TASKS.includes(task.status))
    .sort((a, b) => (a.due_date || '9').localeCompare(b.due_date || '9')),
)
const tasksSection = computed(() => ({
  name: 'tasks',
  label: '',
  component: markRaw(InboxPanelList),
  props: {
    title: __('Tasks'),
    count: openTasks.value.length,
    loading: !isRecordTimelineLoaded(props.record.doctype, props.record.name),
    emptyLabel: __('No open tasks'),
    addLabel: hasCreatePermission('CRM Task') ? __('New task') : '',
    onAdd: () =>
      openActivityForm('task', props.record.doctype, props.record.name),
    items: openTasks.value.map((task) => ({
      name: task.name,
      label: task.title,
      detail: formatTaskDue(task, 'day'),
      detailClass: isTaskOverdue(task) ? 'text-ink-red-4' : '',
      icon: markRaw(TaskStatusIcon),
      iconProps: { status: task.status },
      onClick: () => openRecordDialog(router, 'CRM Task', task),
    })),
  },
}))

// what the record panel gives a section's component, then its own props
function getProps(section) {
  return {
    doctype: props.record.doctype,
    docname: props.record.name,
    doc: doc.value,
    section,
    ...section.props,
  }
}
</script>
