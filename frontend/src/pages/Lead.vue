<template>
  <LayoutHeader :to="embedded ? '#split-pane-header' : ''">
    <template #left-header>
      <h1 v-if="embedded" class="truncate text-lg-medium text-ink-gray-9">
        {{ doc.name || errorTitle ? title : '' }}
      </h1>
      <Breadcrumbs v-else :items="breadcrumbs">
        <template #prefix="{ item }">
          <Icon v-if="item.icon" :icon="item.icon" class="mr-2 h-4" />
        </template>
      </Breadcrumbs>
    </template>
    <template v-if="!errorTitle" #right-header>
      <Button
        v-if="embedded"
        icon="lucide-maximize-2"
        :label="__('Open full page')"
        :tooltip="__('Open full page')"
        :route="fullPageRoute"
      />
      <CustomActions
        v-if="document._actions?.length"
        :actions="document._actions"
      />
      <CustomActions
        v-if="document.actions?.length"
        :actions="document.actions"
      />
      <EnrichFromWebsite
        doctype="CRM Lead"
        :docname="leadId"
        :website="doc.website"
        @done="onEnriched"
      />
      <AssignTo
        v-model="assignees.data"
        doctype="CRM Lead"
        :docname="leadId"
        @saved="emit('changed')"
      />
      <Dropdown v-if="doc && document.statuses" :options="statuses" align="end">
        <template #default="{ open }">
          <Button
            v-if="doc.status"
            :label="statusLabel(doc.status)"
            :iconRight="open ? 'lucide-chevron-up' : 'lucide-chevron-down'"
          >
            <template #prefix>
              <IndicatorIcon :class="getLeadStatus(doc.status).color" />
            </template>
          </Button>
        </template>
      </Dropdown>
      <Tooltip
        :disabled="!isLeadConversionDisabled"
        :text="__('Cannot convert a lost lead to deal')"
      >
        <div class="inline-flex">
          <Button
            :label="__('Convert to Deal')"
            variant="solid"
            :disabled="isLeadConversionDisabled"
            @click="showConvertToDealModal = true"
          />
        </div>
      </Tooltip>
    </template>
  </LayoutHeader>
  <div
    v-if="doc.name && areScriptsReady"
    class="flex h-full overflow-hidden"
    :class="[
      embedded ? 'min-h-0 flex-1' : 'split-record-surface',
      { '!hidden': isFeedPending },
    ]"
  >
    <Tabs
      v-model="activeTab"
      :tabs="tabs"
      class="flex flex-1 overflow-hidden flex-col [&_[role='tab']]:px-1 [&_[role='tab']]:shrink-0 [&_[role='tablist']]:px-5 [&_[role='tablist']::-webkit-scrollbar]:h-0 [&_[role='tablist']]:min-h-[45px] [&_[role='tablist']]:gap-[22px] [&>[role='tabpanel']:not([hidden])]:flex [&>[role='tabpanel']:not([hidden])]:grow [&>[data-slot=tab-list]]:overflow-x-auto [&_[data-slot=tab-indicator]]:translate-y-0 [&>[data-slot=tab-panel]]:min-h-0 [&>[data-slot=tab-panel]]:flex-col [&>[data-slot=tab-panel]]:overflow-auto"
    >
      <template #tab-panel>
        <Activities
          ref="activities"
          v-model:reload="reload"
          v-model:activeTab="activeTab"
          doctype="CRM Lead"
          :docname="leadId"
          :tabs="tabs"
          @beforeSave="beforeStatusChange"
          @afterSave="reloadResources"
        />
      </template>
    </Tabs>
    <Resizer
      v-if="!embedded"
      class="flex flex-col justify-between border-l"
      side="right"
    >
      <div
        class="flex h-[45px] cursor-copy items-center border-b px-5 py-2.5 text-lg-medium text-ink-gray-9"
        @click="copyToClipboard(leadId)"
      >
        {{ __(leadId) }}
      </div>
      <FileUploader
        :validateFile="validateIsImageFile"
        @success="(file) => updateField('image', file.file_url)"
      >
        <template #default="{ openFileSelector }">
          <div class="flex items-center justify-start gap-5 border-b p-5">
            <div class="group relative size-12">
              <Avatar
                size="3xl"
                class="size-12"
                :label="title"
                :image="doc.image || doc.organization_logo"
              />
              <component
                :is="doc.image ? Dropdown : 'div'"
                v-bind="
                  doc.image
                    ? {
                        options: [
                          {
                            icon: 'lucide-upload',
                            label: doc.image
                              ? __('Change Image')
                              : __('Upload Image'),
                            onClick: openFileSelector,
                          },
                          {
                            icon: 'lucide-trash-2',
                            label: __('Remove Image'),
                            onClick: () => updateField('image', ''),
                          },
                        ],
                      }
                    : { onClick: openFileSelector }
                "
                class="!absolute bottom-0 left-0 right-0"
              >
                <div
                  class="z-1 absolute bottom-0.5 left-0 right-0.5 flex h-9 cursor-pointer items-center justify-center rounded-b-full bg-black bg-opacity-40 pt-3 opacity-0 duration-300 ease-in-out group-hover:opacity-100"
                  style="
                    -webkit-clip-path: inset(12px 0 0 0);
                    clip-path: inset(12px 0 0 0);
                  "
                >
                  <CameraIcon class="size-4 cursor-pointer text-white" />
                </div>
              </component>
            </div>
            <div class="flex min-w-0 flex-1 flex-col gap-2.5 truncate">
              <Tooltip :text="doc.lead_name || __('Set First Name')">
                <div class="truncate text-3xl-medium text-ink-gray-9">
                  {{ title }}
                </div>
              </Tooltip>
              <RecordQuickActions :actions="quickActions" @run="runQuickAction">
                <template #followUp>
                  <FollowUpPopover
                    doctype="CRM Lead"
                    :docname="leadId"
                    :title="followUpTitle"
                    @created="reloadActivities"
                  />
                </template>
              </RecordQuickActions>
              <ErrorMessage :message="__(error)" />
            </div>
          </div>
        </template>
      </FileUploader>
      <NextFollowUp
        :tasks="activities?.all_activities?.data?.tasks"
        @open="(task) => activities.modalRef.showTask(task)"
        @change="reloadActivities"
      />
      <SLASection
        v-if="doc.sla_status"
        v-model="doc"
        @updateField="updateField"
      />
      <div
        v-if="sections.data"
        class="flex flex-1 flex-col justify-between overflow-hidden"
      >
        <SidePanelLayout
          :sections="sections.data"
          doctype="CRM Lead"
          :docname="leadId"
          @reload="sections.reload"
          @beforeFieldChange="beforeStatusChange"
          @afterFieldChange="reloadResources"
        />
      </div>
    </Resizer>
  </div>
  <ErrorPage
    v-else-if="errorTitle"
    :errorTitle="errorTitle"
    :errorMessage="errorMessage"
  />
  <SplitPaneSkeleton v-else-if="embedded" />
  <!-- one skeleton until the activity is in, not a skeleton and then a spinner -->
  <SplitPaneSkeleton v-if="isFeedPending" />
  <ConvertToDealModal
    v-if="showConvertToDealModal"
    v-model="showConvertToDealModal"
    :lead="doc"
  />
  <FilesUploader
    v-model="showFilesUploader"
    doctype="CRM Lead"
    :docname="leadId"
    @after="
      () => {
        activities?.all_activities?.reload()
        changeTabTo('attachments')
      }
    "
  />
  <DeleteLinkedDocModal
    v-if="showDeleteLinkedDocModal"
    v-model="showDeleteLinkedDocModal"
    :doctype="'CRM Lead'"
    :docname="leadId"
    :title="doc.lead_name"
    name="Leads"
    :route="embedded ? listRoute : null"
    :reload="embedded ? () => emit('changed') : null"
  />
  <LostReasonModal
    v-if="showLostReasonModal"
    v-model="showLostReasonModal"
    doctype="CRM Lead"
    :document="document"
  />
</template>
<script setup>
import DeleteLinkedDocModal from '@/components/DeleteLinkedDocModal.vue'
import ErrorPage from '@/components/ErrorPage.vue'
import SplitPaneSkeleton from '@/components/SplitView/SplitPaneSkeleton.vue'
import { useSplitRecord } from '@/composables/splitRecord'
import Icon from '@/components/Icon.vue'
import Resizer from '@/components/Resizer.vue'
import ActivityIcon from '@/components/Icons/ActivityIcon.vue'
import EmailIcon from '@/components/Icons/EmailIcon.vue'
import CommentIcon from '@/components/Icons/CommentIcon.vue'
import DetailsIcon from '@/components/Icons/DetailsIcon.vue'
import EventIcon from '@/components/Icons/EventIcon.vue'
import PhoneIcon from '@/components/Icons/PhoneIcon.vue'
import TaskIcon from '@/components/Icons/TaskIcon.vue'
import NoteIcon from '@/components/Icons/NoteIcon.vue'
import WhatsAppIcon from '@/components/Icons/WhatsAppIcon.vue'
import IndicatorIcon from '@/components/Icons/IndicatorIcon.vue'
import CameraIcon from '@/components/Icons/CameraIcon.vue'
import AttachmentIcon from '@/components/Icons/AttachmentIcon.vue'
import LostReasonModal from '@/components/Modals/LostReasonModal.vue'
import LayoutHeader from '@/components/LayoutHeader.vue'
import Activities from '@/components/Activities/Activities.vue'
import AssignTo from '@/components/AssignTo.vue'
import FilesUploader from '@/components/FilesUploader/FilesUploader.vue'
import SidePanelLayout from '@/components/SidePanelLayout.vue'
import SLASection from '@/components/SLASection.vue'
import CustomActions from '@/components/CustomActions.vue'
import ConvertToDealModal from '@/components/Modals/ConvertToDealModal.vue'
import EnrichFromWebsite from '@/components/EnrichFromWebsite.vue'
import FollowUpPopover from '@/components/FollowUp/FollowUpPopover.vue'
import RecordQuickActions from '@/components/GenericRecord/RecordQuickActions.vue'
import NextFollowUp from '@/components/FollowUp/NextFollowUp.vue'
import {
  openWebsite,
  setupCustomizations,
  copyToClipboard,
  validateIsImageFile,
  isTranslatable,
} from '@/utils'
import { getView } from '@/utils/view'
import { getSettings } from '@/stores/settings'
import { globalStore } from '@/stores/global'
import { statusesStore } from '@/stores/statuses'
import { getMeta } from '@/stores/meta'
import { useDocument } from '@/data/document'
import { useScriptsReady } from '@/composables/useScriptsReady'
import { mergeFormTabs, composerTab } from '@/utils/formTabs'
import { orderByName } from '@/utils/pageExtensions'
import { getSidePanelQuickActions } from '@/utils/sidePanelQuickActions'
import { openFollowUpForm, useAddFollowUp } from '@/composables/followUp'
import { whatsappEnabled } from '@/composables/whatsapp'
import { callEnabled } from '@/composables/telephony'
import { useCommandPaletteContext } from '@/composables/useCommandPalette'
import { flattenCommandActions } from '@/utils/commandPalette'
import { recordCommands } from '@/components/CommandPalette/recordCommands'
import {
  createResource,
  FileUploader,
  Dropdown,
  Tooltip,
  Avatar,
  Tabs,
  Breadcrumbs,
  call,
  usePageMeta,
  toast,
} from 'frappe-ui'
import { ref, computed, watch, nextTick, onMounted } from 'vue'
import { useRouter, useRoute } from 'vue-router'
import { useActiveTabManager } from '@/composables/useActiveTabManager'
import { useStorage } from '@vueuse/core'
import { useUnsavedChangesWarning } from '@/composables/useUnsavedChangesWarning'
import { useVisitedRecords } from '@/composables/useVisitedRecords'

const { brand } = getSettings()
const { $dialog, $socket, makeCall } = globalStore()
const { statusOptions, getLeadStatus } = statusesStore()
const { doctypeMeta } = getMeta('CRM Lead')

const route = useRoute()
const router = useRouter()

const props = defineProps({
  leadId: { type: String, required: true },
  // drawn in a split view's pane: no side panel, header in the pane's header
  embedded: { type: Boolean, default: false },
})

const emit = defineEmits(['changed'])

const reload = ref(false)
const activities = ref(null)
const isFeedPending = computed(() => {
  if (!props.embedded || !activities.value) return false
  const feed = activities.value.all_activities
  return !feed?.data && !feed?.error
})
const errorTitle = ref('')
const errorMessage = ref('')
const showDeleteLinkedDocModal = ref(false)
const showConvertToDealModal = ref(false)
const showFilesUploader = ref(false)

const {
  triggerOnChange,
  triggerOnRender,
  assignees,
  permissions,
  document,
  scripts,
  hasNoPageScripts,
  error,
} = useDocument('CRM Lead', props.leadId)
// held until the page scripts ran, so a tab or field one hides never shows first
const areScriptsReady = useScriptsReady(document, hasNoPageScripts)

const { fullPageRoute, listRoute, onChanged } = useSplitRecord(
  'CRM Lead',
  props.leadId,
  { document },
)
if (props.embedded) onChanged(() => emit('changed'))

const canDelete = computed(() => permissions.data?.permissions?.delete || false)

const doc = computed(() => document.doc || {})
const isLeadConversionDisabled = computed(
  () => doc.value.status && getLeadStatus(doc.value.status)?.type === 'Lost',
)

useUnsavedChangesWarning(() => document.isDirty)

const { markVisited } = useVisitedRecords('CRM Lead')

onMounted(async () => {
  if (document.doc) await triggerOnRender()
  markVisited(props.leadId)
})

watch(error, (err) => {
  if (err) {
    errorTitle.value = __(
      err.exc_type == 'DoesNotExistError'
        ? __('Document not found')
        : __('Error occurred'),
    )
    errorMessage.value = __(err.messages?.[0] || __('An error occurred'))
  } else {
    errorTitle.value = ''
    errorMessage.value = ''
  }
})

watch(
  () => document.doc,
  async (_doc) => {
    if (scripts.data?.length) {
      let s = await setupCustomizations(scripts.data, {
        doc: _doc,
        $dialog,
        $socket,
        router,
        updateField,
        deleteDoc: deleteLead,
        call,
      })
      document._actions = s.actions || []
      document._statuses = s.statuses || []
    }
  },
  { once: true },
)

const breadcrumbs = computed(() => {
  let items = [{ label: __('Leads'), route: { name: 'Leads' } }]

  if (route.query.view || route.query.viewType) {
    let view = getView(route.query.view, route.query.viewType, 'CRM Lead')
    if (view) {
      items.push({
        label: __(view.label),
        icon: view.icon,
        route: {
          name: 'Leads',
          params: {
            viewType: route.query.viewType,
            // back to the split view with this record still open
            ...(route.query.viewType === 'split' && { recordId: props.leadId }),
          },
          query: { view: route.query.view },
        },
      })
    }
  }

  items.push({
    label: title.value,
    route: {
      name: 'Lead',
      params: { leadId: props.leadId },
      query: route.query,
    },
  })
  return items
})

const title = computed(() => {
  let t = doctypeMeta.value?.title_field || 'name'
  return doc.value?.[t] || props.leadId
})

const followUpTitle = computed(() =>
  __('Follow up with {0}', [
    doc.value.lead_name || doc.value.organization || title.value,
  ]),
)

function reloadActivities() {
  activities.value?.all_activities?.reload()
}

const statuses = computed(() => {
  let customStatuses = document.statuses?.length
    ? document.statuses
    : document._statuses || []
  return statusOptions('lead', customStatuses, triggerStatusChange)
})

useCommandPaletteContext(() => leadCommands())

function leadCommands() {
  const commands = [
    statusCommand(),
    ...flatStatusCommands(),
    ...recordCommands(paletteContext()),
    ...communicationCommands(),
  ]
  commands.push(...scriptCommands())
  if (!isLeadConversionDisabled.value)
    commands.push({
      id: 'lead-convert',
      title: 'Convert to deal',
      group: 'Lead',
      icon: 'repeat-2',
      perform: () => (showConvertToDealModal.value = true),
    })
  if (canDelete.value) commands.push(deleteLeadCommand())
  return commands
}

function paletteContext() {
  return {
    doctype: 'CRM Lead',
    docname: props.leadId,
    group: 'Lead',
    assignees,
    tabs,
    changeTabTo,
    activities: () => activities.value,
    hasEmail: () => Boolean(doc.value?.email),
    openEmailBox,
    openFileUploader: () => (showFilesUploader.value = true),
  }
}

function statusCommand() {
  return {
    id: 'lead-status',
    title: 'Change status',
    group: 'Lead',
    icon: 'circle-dot',
    children: async () => statusChildren(statuses.value),
  }
}

function statusChildren(options) {
  return options.map((option) => ({
    id: `lead-status-${option.label}`,
    title: option.label,
    translate: false,
    icon: option.icon,
    checked: option.value === doc.value.status,
    perform: option.onClick,
  }))
}

// Typing a status name sets it in one Enter, without drilling in.
function flatStatusCommands() {
  return statuses.value.map((option) => ({
    id: `lead-status-flat-${option.label}`,
    title: __('Set status: {0}', [option.label]),
    translate: false,
    group: 'Lead',
    icon: option.icon,
    hideWhenEmpty: true,
    keywords: option.label,
    checked: option.value === doc.value.status,
    perform: option.onClick,
  }))
}

function communicationCommands() {
  const commands = []
  if (doc.value.email) {
    commands.push({
      id: 'lead-email',
      title: 'Send email',
      group: 'Lead',
      icon: 'mail',
      perform: openEmailBox,
    })
  }
  if (doc.value.mobile_no && callEnabled.value) {
    commands.push({
      id: 'lead-call',
      title: 'Make a call',
      group: 'Lead',
      icon: 'phone',
      perform: () => makeCall(doc.value.mobile_no),
    })
  }
  return commands
}

function scriptCommands() {
  return flattenCommandActions([
    ...(document._actions || []),
    ...(document.actions || []),
  ])
    .filter(
      (action) =>
        action.label &&
        action.onClick &&
        (!action.condition || action.condition()),
    )
    .map((action, index) => ({
      id: `lead-script-${index}-${action.label}`,
      title: action.label,
      group: 'Lead',
      icon: action.icon || 'zap',
      perform: () => action.onClick(() => {}),
    }))
}

function deleteLeadCommand() {
  return {
    id: 'lead-delete',
    title: 'Delete lead',
    group: 'Lead',
    icon: 'trash-2',
    perform: deleteLead,
  }
}

usePageMeta(() => {
  return { title: title.value, icon: brand.favicon }
})

const tabs = computed(() => {
  let tabOptions = [
    {
      name: 'Activity',
      value: 'activity',
      label: __('Activity'),
      iconLeft: ActivityIcon,
    },
    {
      name: 'Emails',
      value: 'emails',
      label: __('Emails'),
      iconLeft: EmailIcon,
    },
    {
      name: 'Comments',
      value: 'comments',
      label: __('Comments'),
      iconLeft: CommentIcon,
    },
    {
      name: 'Data',
      value: 'data',
      label: __('Data'),
      iconLeft: DetailsIcon,
    },
    {
      name: 'Events',
      value: 'events',
      label: __('Events'),
      iconLeft: EventIcon,
    },
    {
      name: 'Calls',
      value: 'calls',
      label: __('Calls'),
      iconLeft: PhoneIcon,
    },
    {
      name: 'Tasks',
      value: 'tasks',
      label: __('Tasks'),
      iconLeft: TaskIcon,
    },
    {
      name: 'Notes',
      value: 'notes',
      label: __('Notes'),
      iconLeft: NoteIcon,
    },
    {
      name: 'Attachments',
      value: 'attachments',
      label: __('Attachments'),
      iconLeft: AttachmentIcon,
    },
    {
      name: 'WhatsApp',
      value: 'whatsapp',
      label: __('WhatsApp'),
      iconLeft: WhatsAppIcon,
      condition: () => whatsappEnabled.value,
    },
  ]
  // a script's tabOrder moves its tabs to the front
  return orderByName(
    mergeFormTabs(tabOptions, document.tabs),
    document.tabOrder,
  )
})

// the side panel's quick actions; the ones that do not fit go into its ⋯
const quickActions = computed(() =>
  getSidePanelQuickActions({
    canCall: callEnabled.value,
    canEmail: Boolean(emailTab.value),
    canDelete: canDelete.value,
    scriptActions: document.quickActions,
    handlers: {
      call: () =>
        doc.value.mobile_no
          ? makeCall(doc.value.mobile_no)
          : toast.error(__('Please set a mobile number to make calls')),
      email: () =>
        doc.value.email
          ? openEmailBox()
          : toast.error(__('Please set an email address to send emails')),
      website: () =>
        doc.value.website
          ? openWebsite(doc.value.website)
          : toast.error(__('Please set a website to visit')),
      attach: () => (showFilesUploader.value = true),
      followUp: openFollowUp,
      delete: deleteLead,
    },
  }),
)

function runQuickAction(key) {
  quickActions.value.find((action) => action.key === key)?.run()
}

// Follow up from the ⋯ menu, where its popover has no button to open from
const { recordCreated } = useAddFollowUp()
function openFollowUp() {
  openFollowUpForm({
    doctype: 'CRM Lead',
    docname: props.leadId,
    title: followUpTitle.value,
    afterInsert: () => {
      recordCreated('CRM Lead')
      reloadActivities()
    },
  })
}

const { activeTab, changeTabTo } = useActiveTabManager(
  tabs,
  useStorage('lastLeadTab', ''),
)

const sections = createResource({
  url: 'crm.fcrm.doctype.crm_fields_layout.crm_fields_layout.get_sidepanel_sections',
  cache: ['sidePanelSections', 'CRM Lead'],
  params: { doctype: 'CRM Lead' },
  auto: !props.embedded,
})

async function triggerStatusChange(value) {
  await triggerOnChange('status', value)
  setLostReason()
}

function updateField(name, value) {
  value = Array.isArray(name) ? '' : value
  let oldValues = Array.isArray(name) ? {} : doc.value[name]

  if (Array.isArray(name)) {
    name.forEach((field) => (doc.value[field] = value))
  } else {
    doc.value[name] = value
  }

  document.save.submit(null, {
    onSuccess: () => (reload.value = true),
    onError: () => {
      if (Array.isArray(name)) {
        name.forEach((field) => (doc.value[field] = oldValues[field]))
      } else {
        doc.value[name] = oldValues
      }
    },
  })
}

function deleteLead() {
  showDeleteLinkedDocModal.value = true
}

const emailTab = computed(() => composerTab(tabs.value, activeTab.value))

function openEmailBox() {
  if (!emailTab.value) return
  changeTabTo(emailTab.value)
  nextTick(() => activities.value?.emailBox?.openEmailBox())
}

function statusLabel(status) {
  if (isTranslatable('CRM Lead Status')) return __(status)
  return status
}

const showLostReasonModal = ref(false)

function setLostReason() {
  if (
    getLeadStatus(document.doc.status).type !== 'Lost' ||
    (document.doc.lost_reason && document.doc.lost_reason !== 'Other') ||
    (document.doc.lost_reason === 'Other' && document.doc.lost_notes)
  ) {
    document.save.submit(null, {
      onSuccess: () => sections.reload(),
    })
    return
  }

  showLostReasonModal.value = true
}

function beforeStatusChange(data) {
  if (
    Object.hasOwn(data ?? {}, 'status') &&
    getLeadStatus(data.status).type == 'Lost'
  ) {
    setLostReason()
  } else {
    document.save.submit(null, {
      onSuccess: () => reloadResources(data),
    })
  }
}

function onEnriched() {
  document.reload?.()
  sections.reload()
}

function reloadResources(data) {
  if (Object.hasOwn(data ?? {}, 'lead_owner')) {
    assignees.reload()
  }
  if (
    Object.hasOwn(data ?? {}, 'status') &&
    getLeadStatus(data.status).type != 'Lost'
  ) {
    sections.reload()
  }
}
</script>
