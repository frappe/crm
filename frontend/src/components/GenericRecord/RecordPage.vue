<template>
  <LayoutHeader v-if="!isPhone">
    <template #left-header>
      <div v-if="isCustomizing" class="flex min-w-0 items-baseline gap-3">
        <span class="truncate text-lg font-medium text-ink-gray-9">
          {{ __('Arrange {0} page', [getDoctypeNoun(doctype)]) }}
        </span>
        <span class="truncate text-base text-ink-gray-5">
          {{ customizeStatus }}
        </span>
      </div>
      <template v-else>
        <ViewBreadcrumbs
          :label="getDoctypeLabel(doctype)"
          :route="getDoctypeRoute(doctype)"
          :view="viewCrumb"
        >
          <span
            v-if="title"
            class="min-w-0 truncate px-1 py-1 text-lg-medium text-ink-gray-9"
            :title="title"
          >
            {{ title }}
          </span>
        </ViewBreadcrumbs>
        <Badge
          v-if="statusBadge"
          :label="__(statusBadge.label)"
          :theme="statusBadge.theme"
          variant="subtle"
        />
      </template>
    </template>
    <template v-if="isCustomizing" #right-header>
      <Button
        variant="ghost"
        :label="__('Reset to default')"
        :disabled="
          !customize.state.hasSiteLayout ||
          customize.state.isSaving ||
          customize.state.isLocked
        "
        :tooltip="
          customize.state.hasSiteLayout
            ? ''
            : __('The page shows its default layout')
        "
        @click="customize.reset"
      />
      <Button :label="__('Cancel')" @click="customize.cancel" />
      <Button
        variant="solid"
        :label="__('Save')"
        :disabled="!customize.isDirty.value || customize.state.isLocked"
        :loading="customize.state.isSaving"
        @click="customize.save"
      />
    </template>
    <template v-else-if="state === 'loaded'" #right-header>
      <!-- one ⋯: a script's menus and buttons that do not fit, then the page's own.
           It takes the header's free space, so components after it stay on the right -->
      <CustomActions :actions="headerButtons" :menuActions="moreActions" />
      <component
        :is="item.component"
        v-for="item in headerComponents"
        :key="item.name || item.label"
        v-bind="getScriptProps(item, 'action')"
        @reload="reloadRecord"
      />
      <!-- the status picker sits at Save's left hand -->
      <RecordStatus
        ref="statusControl"
        v-bind="statusProps"
        part="picker"
        @setStatus="setStatus"
        @changed="document.reload()"
      />
      <!-- always here, as in desk v2; Submit waits for it -->
      <Button
        :label="__('Save')"
        iconLeft="lucide-save"
        :disabled="!document.isDirty || document.enriching"
        :loading="document.save.loading"
        :tooltip="
          document.isDirty
            ? __('Save ({0})', [isMac ? '⌘S' : 'Ctrl+S'])
            : __('No changes to save')
        "
        @click="save"
      />
      <RecordStatus
        v-bind="statusProps"
        part="primary"
        @changed="document.reload()"
      />
      <!-- a script's main action ends the header -->
      <PrimaryAction
        v-for="action in primaryButtons"
        :key="action.name || action.label"
        :action="action"
      />
    </template>
    <template v-else-if="state === 'loading'" #right-header>
      <Skeleton class="h-7 w-7 rounded" />
      <Skeleton class="h-7 w-16 rounded" />
    </template>
  </LayoutHeader>
  <!-- while a phone record loads, its header already leads back to the list -->
  <RecordHeaderPhone v-if="isPhone && state === 'loading'" :doctype="doctype" />
  <ErrorPage
    v-if="state === 'not-permitted'"
    :errorTitle="__('Not permitted')"
    :errorMessage="__('You do not have permission to read {0}', [name])"
  />
  <ErrorPage
    v-else-if="state === 'not-found'"
    :errorTitle="__('Document not found')"
    :errorMessage="__('{0} {1} does not exist', [__(doctype), name])"
  />
  <ErrorPage
    v-else-if="state === 'error'"
    :errorTitle="__('Error occurred')"
    :errorMessage="document.get.error?.messages?.[0] || __('An error occurred')"
  />
  <RecordPagePhone
    v-else-if="state === 'loaded' && isPhone"
    ref="phonePage"
    v-model:activeTab="activeTab"
    :doctype="doctype"
    :name="name"
    :meta="meta"
    :title="title"
    :subtitle="subtitle"
    :tabs="tabs"
    :areTabsReady="areTabsReady"
    :panelSections="panelSections"
    :glanceSections="phoneSections.glances"
    :lockReason="lockReason"
    :canEmail="hasEmail(meta)"
    :canDuplicate="Boolean(permissions.data?.permissions?.create)"
    :canDelete="canDelete"
    :headerActions="headerButtons"
    :headerComponents="headerComponents"
    :primaryActions="primaryButtons"
    :getScriptProps="getScriptProps"
    :timeline="timeline"
    :paginate="paginate"
    :getTabActivities="getTabActivities"
    :connections="connections"
    :attachmentsVersion="attachmentsVersion"
    :onRefresh="refreshRelated"
    @setImage="(url) => saveField(meta.image_field, url)"
    @attached="showAttachments"
    @duplicate="duplicate"
    @openDesk="openInDesk"
    @delete="confirmDelete"
    @reload="reloadRecord"
  >
    <template #status>
      <RecordStatus
        ref="statusControl"
        v-bind="statusProps"
        @setStatus="setStatus"
        @changed="document.reload()"
      />
    </template>
    <template #banner>
      <ConflictBanner
        v-if="document.conflict"
        :meta="meta"
        :doctype="doctype"
        :name="name"
      />
    </template>
  </RecordPagePhone>
  <div v-else-if="state === 'loaded'" class="flex h-full min-h-0 flex-col">
    <ConflictBanner
      v-if="document.conflict"
      :meta="meta"
      :doctype="doctype"
      :name="name"
    />
    <div class="flex min-h-0 flex-1">
      <!-- the composer band floats over the foot of the tab panel -->
      <div class="relative flex min-w-0 flex-1 flex-col">
        <!-- held until the scripts ran, so their tabs and tabOrder never make the tabs jump -->
        <div v-if="!areTabsReady" class="flex-1">
          <div class="h-[45px] border-b" />
        </div>
        <Tabs
          v-else
          ref="tabsRef"
          v-model="shownTab"
          as="div"
          class="flex flex-1 flex-col overflow-hidden [&>[role='tabpanel']:not([hidden])]:flex [&>[role='tabpanel']:not([hidden])]:grow [&>[data-slot=tab-panel]]:min-h-0 [&>[data-slot=tab-panel]]:flex-col [&>[data-slot=tab-panel]]:overflow-auto"
          @scroll.capture="(event) => onScroll(event, activeTab)"
        >
          <template v-if="isCustomizing">
            <CustomizeTabBar
              :list="customize.state.tabs"
              :previewTab="previewTab"
              @preview="setPreviewTab"
            />
            <CustomizeNotices
              :notices="customize.notices.value"
              :footnote="customize.footnote.value"
            />
          </template>
          <RecordTabBar v-else :tabs="tabs" :activeTab="activeTab">
            <RecordTabAction
              v-if="openTab"
              :tab="openTab"
              :name="name"
              :linkedList="
                openTab.linkedList
                  ? getLinkedList(openTab.linkedList, name)
                  : null
              "
              @run="runTabAction"
              @linked="refreshRelated"
            />
          </RecordTabBar>
          <!-- while the page is customized, the tab it previews is inert -->
          <TabPanel
            v-for="tab in bodyTabs"
            :key="tab.value"
            :value="tab.value"
            :inert="isCustomizing || undefined"
          >
            <!-- a linked list spans the page as the list page does, with its own
                 gutter; every other tab sits in the centred column Details and the
                 timelines keep themselves; `.activity` rows drop their own side padding there -->
            <div
              v-if="
                tab.component ||
                ['attachments', 'connections'].includes(tab.value)
              "
              class="flex min-h-0 w-full flex-1 flex-col"
              :class="
                !tab.linkedList && 'mx-auto max-w-3xl px-5 [&_.activity]:px-0'
              "
            >
              <component
                :is="tab.component"
                v-if="tab.component"
                v-bind="getScriptProps(tab, 'tab')"
              />
              <AttachmentsTab
                v-else-if="tab.value === 'attachments'"
                :key="attachmentsVersion"
                :doctype="doctype"
                :docname="name"
                :action="tab.action"
                @runAction="runTabAction"
              />
              <ConnectionsTab v-else :groups="connections" />
            </div>
            <template v-else-if="tab.value === 'details'">
              <DataFields flat :doctype="doctype" :docname="name" />
            </template>
            <RecordTimeline
              v-else
              :doctype="doctype"
              :name="name"
              :timelineRows="document.timelineRows"
              :activities="getTabActivities(tab)"
              :allActivities="sortedActivities"
              :loading="timeline.loading"
              :paginate="tab.value === 'activity' ? paginate : null"
              :tab="tab.value"
              :label="tab.label"
              :icon="tab.iconLeft"
              :action="tab.action"
              :bottomInset="
                COMPOSER_TABS.includes(tab.value) ? composerInset : 0
              "
              @runAction="runTabAction"
            />
          </TabPanel>
        </Tabs>
        <p
          v-if="isCustomizing && (previewLabel || customize.state.isLocked)"
          class="flex h-14 shrink-0 items-center justify-center gap-2 text-base text-ink-gray-5"
        >
          <span class="lucide-lock size-4" aria-hidden="true" />
          {{
            customize.state.isLocked
              ? __('Locked while Flow works')
              : __('Preview of {0}. Click a tab to preview it.', [previewLabel])
          }}
        </p>
        <!-- Ask Flow docks under the centre, on its lanes; it covers nothing else -->
        <div
          v-if="isCustomizing && canAskFlow"
          class="mx-auto w-full max-w-3xl shrink-0 px-5 pb-4"
        >
          <ArrangeFlowBox
            :doctype="doctype"
            :label="getDoctypeNoun(doctype)"
            :customize="customize"
            @open-page-scripts="
              customize.leave(() => (showPageScripts = true))
            "
            @open-edit-fields="openEditFields"
          />
        </div>
        <RecordComposer
          ref="composer"
          v-model:doc="document.doc"
          v-model:inset="composerInset"
          :doctype="doctype"
          :title="title"
          :canEmail="hasEmail(meta)"
          :commentOnly="activeTab === 'comments'"
          :shown="isComposerTab && !isCustomizing"
          @sent="timeline.reload()"
        />
      </div>
      <RecordPanel
        :doctype="doctype"
        :name="name"
        :meta="meta"
        :title="title"
        :subtitle="subtitle"
        :isReadOnly="Boolean(lockReason)"
        :actions="quickActions"
        :sections="sections.data ? savedPanelSections : null"
        :getScriptProps="getScriptProps"
        :isCustomizing="isCustomizing"
        @run="runQuickAction"
        @setImage="(url) => saveField(meta.image_field, url)"
        @reloadSections="sections.reload()"
        @peopleChanged="timeline.reload()"
      >
        <template #customizeActions>
          <CustomizeQuickActions :list="customize.state.quickActions" />
        </template>
        <template #customize>
          <CustomizePanelList
            :list="customize.state.panelSections"
            :sections="customizeSections"
            :doctype="doctype"
            :docname="name"
            :getScriptProps="getScriptProps"
          />
        </template>
      </RecordPanel>
    </div>
  </div>
  <RecordPageSkeleton v-else-if="state === 'loading' && !isPhone" />
  <!-- a record script's body stays mounted on every tab, so the header it sets
       stays; it shows in the Overview tab (RecordBodyOutlet) -->
  <div v-if="state === 'loaded' && document.body?.component" hidden>
    <Teleport :to="bodyTarget" :disabled="!bodyTarget">
      <component :is="document.body.component" v-bind="bodyProps" />
    </Teleport>
  </div>
  <AttachFilesModal
    v-model="showFilesUploader"
    :doctype="doctype"
    :docname="name"
    @committed="showAttachments"
  />
  <ConfirmSheet
    v-if="isPhone"
    v-model:open="showDeleteSheet"
    :title="__('Delete {0}?', [title])"
    :message="__('This cannot be undone.')"
    :confirmLabel="__('Delete')"
    theme="red"
    :loading="deleting"
    @confirm="deleteRecord"
  />
  <DataFieldsModal
    v-if="showDataFieldsModal"
    v-model="showDataFieldsModal"
    :doctype="doctype"
    @reload="onDetailsLayoutSaved"
  />
  <SidePanelModal
    v-if="showSidePanelModal"
    v-model="showSidePanelModal"
    :doctype="doctype"
    @reload="sections.reload()"
  />
  <PageScriptsDialog
    v-if="showPageScripts"
    v-model="showPageScripts"
    :doctype="doctype"
  />
  <DeleteLinkedDocModal
    v-if="showDeleteModal"
    v-model="showDeleteModal"
    :doctype="doctype"
    :docname="name"
    :title="title !== name ? title : null"
    :route="getDoctypeRoute(doctype, null, listView)"
  />
</template>

<script setup>
import { genericRecordCommands } from '@/components/CommandPalette/genericRecordCommands'
import CustomizeNotices from '@/components/GenericRecord/customize/CustomizeNotices.vue'
import CustomizePanelList from '@/components/GenericRecord/customize/CustomizePanelList.vue'
import CustomizeQuickActions from '@/components/GenericRecord/customize/CustomizeQuickActions.vue'
import CustomizeTabBar from '@/components/GenericRecord/customize/CustomizeTabBar.vue'
import {
  getQuickActionItems,
  getSectionItems,
  getTabItems,
} from '@/components/GenericRecord/customize/pageItems'
import { useCustomizePage } from '@/components/GenericRecord/customize/useCustomizePage'
import {
  canAskFlow,
  loadAskFlowAvailability,
} from '@/components/FlowChat/askFlow'
import { getPageSchema } from '@/pageScripts/schema'
import CustomActions from '@/components/CustomActions.vue'
import ViewBreadcrumbs from '@/components/ViewBreadcrumbs.vue'
import { getViewCrumb } from '@/composables/genericViewMenu'
import { getListViewOrigin } from '@/composables/listRecordRoute'
import DataFields from '@/components/Activities/DataFields.vue'
import DataFieldsModal from '@/components/Modals/DataFieldsModal.vue'
import {
  getBodyButtons,
  getOverviewTab,
  getRecordBodyProps,
} from '@/utils/recordBody'
import RecordBodyOutlet, {
  RECORD_BODY_TARGET,
} from '@/components/GenericRecord/RecordBodyOutlet.vue'
import { getRecordFileBody } from '@/data/script'
import { useRecordBodyData } from '@/data/recordBodyData'
import SidePanelModal from '@/components/Modals/SidePanelModal.vue'
import DeleteLinkedDocModal from '@/components/DeleteLinkedDocModal.vue'
import ErrorPage from '@/components/ErrorPage.vue'
import AttachFilesModal from '@/components/Modals/AttachFilesModal.vue'
import AttachmentsTab from '@/components/GenericRecord/AttachmentsTab.vue'
import ConflictBanner from '@/components/GenericRecord/ConflictBanner.vue'
import ConnectionsTab from '@/components/GenericRecord/ConnectionsTab.vue'
import ConnectionsSection from '@/components/GenericRecord/connections/ConnectionsSection.vue'
import LinkedListPanel from '@/components/GenericRecord/LinkedListPanel.vue'
import LinkedListTab from '@/components/GenericRecord/LinkedListTab.vue'
import PrimaryAction from '@/components/GenericRecord/PrimaryAction.vue'
import ConfirmSheet from '@/components/GenericRecord/phone/ConfirmSheet.vue'
import RecordHeaderPhone from '@/components/GenericRecord/phone/RecordHeaderPhone.vue'
import { openShareDialog } from '@/components/GenericRecord/people/shareDialog'
import RecordPagePhone from '@/components/GenericRecord/phone/RecordPagePhone.vue'
import RecordPageSkeleton from '@/components/GenericRecord/RecordPageSkeleton.vue'
import RecordComposer from '@/components/GenericRecord/RecordComposer.vue'
import RecordPanel from '@/components/GenericRecord/RecordPanel.vue'
import RecordStatus from '@/components/GenericRecord/RecordStatus.vue'
import RecordTabAction from '@/components/GenericRecord/RecordTabAction.vue'
import RecordTabBar from '@/components/GenericRecord/RecordTabBar.vue'
import RecordTimeline from '@/components/GenericRecord/RecordTimeline.vue'
import SLAGlanceRow from '@/components/SLAGlanceRow.vue'
import SLASection from '@/components/SLASection.vue'
import LayoutHeader from '@/components/LayoutHeader.vue'
import { createDocument } from '@/composables/document'
import { isPhone } from '@/composables/phone'
import { getSlaStatusCommands } from '@/composables/slaStatus'
import { useHidePhoneBar } from '@/composables/phoneShell'
import { useRecordSave } from '@/composables/recordSave'
import { useRecordView } from '@/composables/recordView'
import { useSetupFormScripts } from '@/composables/setupFormScripts'
import { useActiveTabManager } from '@/composables/useActiveTabManager'
import { useScriptsReady } from '@/composables/useScriptsReady'
import { useCommandPaletteContext } from '@/composables/useCommandPalette'
import { openEmailTemplatePicker } from '@/composables/recordEmail'
import { useRecordStatus } from '@/composables/useRecordStatus'
import { callEnabled } from '@/composables/telephony'
import { useVisitedRecords } from '@/composables/useVisitedRecords'
import { deleteDocument, isDocumentDeleted, useDocument } from '@/data/document'
import { useLinkedLists } from '@/data/linkedList'
import { shareLinkTitles } from '@/data/linkTitles'
import { subscribeToDoc } from '@framework/ui/socket'
import { openActivityForm, useRecordActivities } from '@/data/recordActivities'
import { hasCreatePermission } from '@/data/permission'
import { useRecordLocks } from '@/data/recordLocks'
import { getHeaderItems } from '@/data/scriptSettings'
import { getSettings } from '@/stores/settings'
import { globalStore } from '@/stores/global'
import { getMeta } from '@/stores/meta'
import { usersStore } from '@/stores/users'
import {
  getDoctypeLabel,
  getDoctypeNoun,
  getDoctypeRoute,
} from '@/utils/doctypeRoutes'
import { CONTACT_ROW_FIELDS } from '@/utils/contactList'
import { isConnectionsSectionShown } from '@/utils/connections'
import { mergeFormTabs } from '@/utils/formTabs'
import {
  addScriptQuickActions,
  getLinkedListDoctypes,
  getPanelLinkedListTabs,
  isPanelSectionOn,
  mergePanelSections,
  orderByName,
  runScriptQuickAction,
  splitHeaderItems,
  toLinkedListTab,
} from '@/utils/pageExtensions'
import { pickImage } from '@/utils/pickImage'
import {
  addActivityMenu,
  canChangeImage as getCanChangeImage,
  canSetStatus as getCanSetStatus,
  createUpdateField,
  getPanelQuickActions,
  getPrintViewUrl,
  getRecordTabs,
  getTabActivities as getRecordTabActivities,
  getRecordTitle,
  getStatusBadge,
  groupConnections,
  hasEmail,
} from '@/utils/recordPage'
import {
  canCreateRecord,
  getDuplicateValues,
  splitPhoneSections,
} from '@/utils/recordPagePhone'
import { applyStatusChange } from '@/utils/recordStatus'
import {
  Badge,
  Button,
  Skeleton,
  TabPanel,
  Tabs,
  call,
  createResource,
  getCachedResource,
  toast,
  usePageMeta,
} from 'frappe-ui'
import {
  computed,
  defineAsyncComponent,
  markRaw,
  onBeforeUnmount,
  onMounted,
  provide,
  shallowRef,
  readonly,
  ref,
  useTemplateRef,
  watch,
} from 'vue'
import { useRoute, useRouter } from 'vue-router'

const props = defineProps({
  doctype: { type: String, required: true },
  name: { type: String, required: true },
})

// the router remounts the page for another record, so these stay fixed
const { doctype, name } = props

const { doctypeMeta: meta } = getMeta(doctype)
// the error page says what went wrong; a toast would repeat it
const {
  document,
  assignees,
  permissions,
  scripts,
  hasNoScripts,
  triggerOnChange,
} = useDocument(doctype, name, {
  checkModified: true,
  toastLoadErrors: false,
})
// a record cached from an earlier visit missed saves made since
if (document.doc && !document.isDirty) document.reload()
const { lockReason } = useRecordLocks(document, meta, permissions)
// the side panel and Details form show the same links' titles
shareLinkTitles(doctype, name)

const state = computed(() => {
  const errorType = document.get.error?.exc_type
  if (errorType === 'PermissionError') return 'not-permitted'
  if (errorType === 'DoesNotExistError') return 'not-found'
  if (document.get.error) return 'error'
  return document.doc && meta.value ? 'loaded' : 'loading'
})

// a phone record page has its own actions at the foot, where the bottom bar was
useHidePhoneBar(() => ['loading', 'loaded'].includes(state.value))

// A record script's body (its Overview tab) sets the title and subtitle the
// record's dialog shows, such as "Outgoing Call" and its time; until its
// scripts ran, a record whose record.js has a body shows no title, not its name.
const bodyHeader = shallowRef({})
const bodyTarget = ref(null)
provide(RECORD_BODY_TARGET, bodyTarget)
const isBodyPending = computed(
  () => Boolean(getRecordFileBody(doctype)) && !document.scriptsLoaded,
)
const title = computed(
  () =>
    bodyHeader.value.title ||
    (isBodyPending.value ? '' : getRecordTitle(meta.value, document.doc, name)),
)
const subtitle = computed(() => bodyHeader.value.subtitle || '')
// a record opened from a list view leads back to it
const listView = getListViewOrigin(useRoute().query)
const viewCrumb = computed(
  () => listView.viewType && getViewCrumb(doctype, listView),
)
const bodyData = useRecordBodyData(
  doctype,
  name,
  () => document.body || getRecordFileBody(doctype),
)
const bodyProps = computed(() =>
  getRecordBodyProps(document.body, {
    doctype,
    name,
    doc: document.doc,
    data: bodyData,
    edit: () => (activeTab.value = 'details'),
    setHeader: (header) => (bodyHeader.value = header || {}),
  }),
)
// the body's buttons: in the header on a computer; on a phone the main one
// ends the card's row and the others go to ⋯, as in its dialog
const bodyButtons = computed(() =>
  getBodyButtons(bodyHeader.value, isPhone.value),
)

const { brand } = getSettings()
usePageMeta(() => ({ title: title.value, icon: brand.favicon }))

const sections = createResource({
  url: 'crm.fcrm.doctype.crm_fields_layout.crm_fields_layout.get_sidepanel_sections',
  method: 'GET',
  cache: ['sidePanelSections', doctype],
  params: { doctype },
  auto: true,
})

const { $dialog, $socket } = globalStore()
const { timeline, paginate } = useRecordActivities(doctype, name, $socket)

const linkedRecords = createResource({
  url: 'crm.api.record.get_connections',
  method: 'GET',
  params: { doctype, name },
  cache: ['Connections', doctype, name],
  auto: true,
})

// a doctype a linkedList already lists, such as a contact's deals, shows once
const linkedListDoctypes = computed(() =>
  getLinkedListDoctypes(document.tabs, document.panelSections),
)
const connections = computed(() =>
  groupConnections(linkedRecords.data || [], getDoctypeRoute).filter(
    (group) => !linkedListDoctypes.value.includes(group.doctype),
  ),
)
// null while the linked records load; a failed load counts as none
const connectionGroups = computed(() => {
  if (linkedRecords.data) return connections.value
  return linkedRecords.error ? [] : null
})
// a desktop shows connections in the side panel once records link here,
// unless a script turned it off
const hasConnectionsSection = computed(
  () =>
    !isPhone.value &&
    isPanelSectionOn(document.panelSections, 'connections') &&
    isConnectionsSectionShown(connectionGroups.value),
)

// with no script to add or move a tab, a cached record opens its tabs at once
const areTabsReady = useScriptsReady(document, hasNoScripts)
// the first tab, Details on a desktop unless a script's tabOrder moved another
// ahead, until the user picks one; a desktop comes back to the tab it left
const tabsRef = useTemplateRef('tabsRef')
const tabsElement = computed(() => tabsRef.value?.$el)
const { pickedTab, pickTab, onScroll, restoreScroll } = useRecordView(
  doctype,
  name,
  tabsElement,
)
if (isPhone.value) pickedTab.value = null
const sortedActivities = computed(() =>
  [...(timeline.data || [])].sort((a, b) =>
    (a.timestamp || '').localeCompare(b.timestamp || ''),
  ),
)
// a record with an SLA shows it at the top of the side panel, as the Lead
// and Deal pages did, and as a glance row on a phone
const slaSection = computed(() => ({
  name: 'sla',
  label: '',
  title: 'SLA',
  phone: 'glance',
  component: markRaw(SLASection),
  row: markRaw(SLAGlanceRow),
  commands: () =>
    getSlaStatusCommands(document.doc.communication_status, (status) =>
      saveField('communication_status', status),
    ),
  props: {
    modelValue: document.doc,
    onUpdateField: saveField,
  },
}))
// a doctype with an SLA field may show the SLA section
const hasSla = computed(() =>
  Boolean(
    meta.value?.fields?.some((field) => field.fieldname === 'sla_status'),
  ),
)
const slaSections = computed(() =>
  document.doc?.sla_status ? [slaSection.value] : [],
)

// A phone's side panel sections: field sections go in its Details sheet, the
// others under the card or in tabs (splitPhoneSections); a script's
// linkedList sections are tabs (getPanelLinkedListTabs).
const panelSections = computed(() =>
  orderByName(
    mergePanelSections(
      [...slaSections.value, ...(sections.data || [])],
      (document.panelSections || []).filter((s) => !s?.linkedList),
    ),
    document.panelSectionOrder,
  ),
)
const phoneSections = computed(() => splitPhoneSections(panelSections.value))

// what the user may add from the tabs' actions: notes, tasks and call logs
// only to a record they may edit
const canAdd = computed(() => {
  const canEdit = lockReason.value !== 'read-only'
  const can = (doctype) =>
    canEdit && canCreateRecord(hasCreatePermission(doctype))
  return {
    task: can('CRM Task'),
    note: can('FCRM Note'),
    logCall: can('CRM Call Log'),
    calling: callEnabled.value,
    upload: !lockReason.value,
  }
})

// every tab with the scripts' tabs and tab order applied, those this record
// does not show too (`isShown: false`), as the Arrange page lists them
const allTabs = computed(() => {
  const builtIn = getRecordTabs({
    meta: meta.value,
    activities: sortedActivities.value,
    connections: connections.value,
    isPhone: isPhone.value,
    hasConnectionsSection: hasConnectionsSection.value,
    can: canAdd.value,
    activityTabs: document.activityTabs,
    withHidden: true,
  }).map((tab) => ({ ...tab, name: tab.label }))
  // a record script's body is the first tab, Overview
  const overview = getOverviewTab(document.body, markRaw(RecordBodyOutlet))
  if (overview) builtIn.unshift({ ...overview, name: overview.label })
  // a phone has no side panel: its linkedList sections, and its sections
  // with a component that are not glance rows, are tabs
  const panelTabs = isPhone.value
    ? [
        ...getPanelLinkedListTabs(document.panelSections, document.tabs),
        ...phoneSections.value.tabs,
      ]
    : []
  const scriptTabs = [...(document.tabs || []), ...panelTabs].map((tab) =>
    toLinkedListTab(tab, LinkedListTab, name),
  )
  const merged = mergeFormTabs(builtIn, scriptTabs, { withHidden: true })
  return orderByName(merged, document.tabOrder)
})

// the tabs the page shows, then Activity's New menu made from the other tabs' actions
const tabs = computed(() =>
  addActivityMenu(
    allTabs.value.filter((tab) => tab.isShown),
    { isPhone: isPhone.value },
  ).map((tab) => ({ ...tab, count: getTabCount(tab) })),
)

// New task and New note join the quick actions where their tab can add one
const hasTabAction = (value) =>
  tabs.value.some((tab) => tab.value === value && tab.action)

// the open tab, whose action ends the tab bar
const openTab = computed(() =>
  tabs.value.find((tab) => tab.value === activeTab.value),
)

// a linkedList tab's records load once per visit, for its count and its body
const { getLinkedList, reloadLinkedLists } = useLinkedLists()

// the tab in the URL hash, else the remembered one if still shown (a phone's
// Comments or a script's tab may be gone), else the first. Set up after
// `tabs` and the linked lists it counts: its hash watcher reads them at once.
const { activeTab } = useActiveTabManager(
  tabs,
  computed({ get: () => pickedTab.value, set: pickTab }),
)
watch(
  () => tabsElement.value && activeTab.value,
  (tab) => tab && restoreScroll(tab),
  { flush: 'post' },
)

function getTabCount(tab) {
  if (tab.count != null) return tab.count
  if (tab.linkedList) {
    return getLinkedList(tab.linkedList, name).resource.data?.total
  }
  return tab.type && getTabActivities(tab).length
}

// a script's component gets what Lead and Deal give a script tab, then its own props
function getScriptProps(item, key) {
  if (item.linkedList) {
    return { ...item.props, linkedList: getLinkedList(item.linkedList, name) }
  }
  return {
    doctype,
    docname: name,
    doc: document.doc,
    [key]: item,
    ...item.props,
  }
}

// header items that draw a component (desktop only), the main action, and
// buttons and menus
const header = computed(() =>
  splitHeaderItems([...(document._actions || []), ...getHeaderItems(document)]),
)
const headerComponents = computed(() => header.value.components)
const headerButtons = computed(() => [
  ...header.value.buttons,
  ...bodyButtons.value.header,
  ...(isPhone.value ? bodyButtons.value.menu : []),
])
const primaryButtons = computed(() =>
  [...header.value.primary, bodyButtons.value.phoneMain].filter(Boolean),
)
// a class script's statuses win over an old setupForm script's
const statuses = computed(() =>
  document.statuses?.length ? document.statuses : document._statuses || [],
)
const recordStatus = useRecordStatus(meta, statuses)
// a desktop shows fields only from a saved Side Panel layout; a phone's
// Details sheet still leads with the default ones. SLA, then Connections,
// come first unless a script's panelSectionOrder moves them. Those this
// record does not show stay with `isShown: false`, as the Arrange page lists them.
const allPanelSections = computed(() =>
  orderByName(
    mergePanelSections(
      [
        ...(hasSla.value
          ? [
              {
                ...slaSection.value,
                isShown: Boolean(document.doc?.sla_status),
              },
            ]
          : []),
        { ...connectionsSection.value, isShown: hasConnectionsSection.value },
        ...(sections.data || []).filter((section) => !section.is_default),
      ],
      document.panelSections,
      { linkedListComponent: LinkedListPanel, docname: name, withHidden: true },
    ),
    document.panelSectionOrder,
  ),
)
const savedPanelSections = computed(() =>
  allPanelSections.value
    .filter((section) => section.isShown !== false)
    .map(toLinkedListPanel),
)

// ConnectionsSection draws its own header, as a linkedList section does
const connectionsSection = computed(() => ({
  name: 'connections',
  label: '',
  component: markRaw(ConnectionsSection),
  props: {
    name,
    title: title.value,
    groups: connectionGroups.value,
    hiddenDoctypes: linkedListDoctypes.value,
    onChanged: refreshRelated,
  },
}))

// a linkedList section draws its own header, with its count and +; contact
// rows need fields a Contact list view may not show
function toLinkedListPanel(section) {
  if (section.component !== LinkedListPanel) return section
  const { linkedList } = section
  const fields = linkedList.doctype === 'Contact' ? CONTACT_ROW_FIELDS : null
  return {
    ...section,
    label: '',
    linkedList: { ...linkedList, fields: linkedList.fields || fields },
    props: {
      ...section.props,
      title: __(section.label || section.name),
      recordDoctype: doctype,
      canEmail: hasEmail(meta.value),
      startsOpen: section.opened !== false,
      onEmail: (email) => runQuickAction('email', email),
    },
  }
}

// the header's status picker and its Submit share these
const statusProps = computed(() => ({
  meta: meta.value,
  doc: document.doc,
  permissions: permissions.data?.permissions || {},
  isDirty: Boolean(document.isDirty),
  isLocked: Boolean(lockReason.value),
  statusKind: recordStatus.kind.value,
  statusOptions: recordStatus.options.value,
}))

const statusBadge = computed(() =>
  state.value === 'loaded'
    ? getStatusBadge(meta.value, document.doc, {
        isLocked: Boolean(lockReason.value),
        statusMeta: recordStatus.statusMeta.value,
      })
    : null,
)

function getTabActivities(tab) {
  return getRecordTabActivities(sortedActivities.value, tab)
}

// The document does not reload itself (see useDocument's checkModified):
// another user's save shows here only while there is nothing unsaved.
function reloadWhenClean(data) {
  if (data?.doctype !== doctype || String(data.name) !== name) return
  if (document.isDirty || data.modified === document.doc?.modified) return
  document.reload()
}
let leaveRoom = () => {}
onMounted(() => {
  leaveRoom = subscribeToDoc($socket, doctype, name)
  $socket?.on('doc_update', reloadWhenClean)
})
onBeforeUnmount(() => {
  leaveRoom()
  $socket?.off('doc_update', reloadWhenClean)
})

const showDeleteModal = ref(false)
const showFilesUploader = ref(false)
const attachmentsVersion = ref(0)

function showAttachments() {
  attachmentsVersion.value++
  activeTab.value = 'attachments'
}

// Frappe deletes only drafts and cancelled records
const canDelete = computed(
  () =>
    Boolean(permissions.data?.permissions?.delete) &&
    document.doc?.docstatus !== 1,
)
const canDuplicate = computed(() =>
  Boolean(permissions.data?.permissions?.create),
)
const { isAdmin, isManager } = usersStore()
const showDataFieldsModal = ref(false)
const showSidePanelModal = ref(false)
const showPageScripts = ref(false)
// the code editor loads only when the dialog opens
const PageScriptsDialog = defineAsyncComponent(
  () => import('@/components/PageScripts/PageScriptsDialog.vue'),
)
// Arrange page's Ask Flow box loads as the mode opens, with its source editor
const loadArrangeFlowBox = () =>
  import('@/components/GenericRecord/customize/ArrangeFlowBox.vue')
const ArrangeFlowBox = defineAsyncComponent(loadArrangeFlowBox)

// whether Flow is on for the user is read as the mode opens, with the mode's own reads
async function openArrangePage() {
  const box = loadAskFlowAvailability().then(
    () => canAskFlow.value && loadArrangeFlowBox(),
  )
  await Promise.all([customize.open(), box])
}

// Ask Flow's link to Edit fields leaves Arrange page first
function openEditFields(which) {
  customize.leave(() => {
    if (which === 'details') showDataFieldsModal.value = true
    else showSidePanelModal.value = true
  })
}

// Arrange page, Edit fields and Page scripts share the ⋯ menu's Customize section; each
// keeps its own permission, and the section goes when none is allowed
const customizeMenu = computed(() => {
  const options = [
    // a System Manager arranges the page for the whole site, on a computer
    isAdmin() &&
      !isPhone.value && {
        label: __('Arrange page'),
        icon: 'lucide-panels-top-left',
        onClick: openArrangePage,
      },
    isManager() && {
      label: __('Edit fields'),
      icon: 'lucide-layout-panel-left',
      submenu: [
        {
          label: __('Details'),
          icon: 'lucide-file-text',
          onClick: () => (showDataFieldsModal.value = true),
        },
        {
          label: __('Side panel'),
          icon: 'lucide-panel-right',
          onClick: () => (showSidePanelModal.value = true),
        },
      ],
    },
    isAdmin() &&
      !isPhone.value && {
        label: __('Page scripts'),
        icon: 'lucide-code',
        onClick: () => (showPageScripts.value = true),
      },
  ].filter(Boolean)
  return options.length > 0 && { group: __('Customize'), options }
})

const moreActions = computed(() =>
  [
    ...bodyButtons.value.menu,
    {
      label: __('Copy record URL'),
      icon: 'lucide-link',
      onClick: copyRecordUrl,
    },
    {
      label: __('Copy record ID'),
      icon: 'lucide-copy',
      onClick: () => copyText(name, __('Record ID copied')),
    },
    canDuplicate.value && {
      label: __('Duplicate'),
      icon: 'lucide-copy-plus',
      onClick: duplicate,
    },
    customizeMenu.value,
    {
      label: __('Open in Desk'),
      icon: 'lucide-external-link',
      onClick: openInDesk,
    },
    canDelete.value && {
      label: __('Delete'),
      icon: 'lucide-trash-2',
      theme: 'red',
      onClick: () => (showDeleteModal.value = true),
    },
  ].filter(Boolean),
)

// the Arrange page's edit mode: the full tab, side panel and quick action
// lists, before the site hides any, are what it arranges
const customize = useCustomizePage({
  doctype,
  document,
  label: getDoctypeNoun(doctype),
  getItems: () => {
    const schema = getPageSchema(doctype)
    return {
      tabs: getTabItems(allTabs.value, {
        builtinNames: schema.getBuiltinNames('tabs'),
        scriptNames: (document.tabs || []).map((tab) => tab.name),
      }),
      panelSections: getSectionItems(allPanelSections.value, {
        noun: getDoctypeNoun(doctype).toLowerCase(),
      }),
      quickActions: getQuickActionItems(allQuickActions.value, {
        builtinNames: schema.getBuiltinNames('quickActions'),
        getKey: (name) => schema.getBuiltinKey('quickActions', name),
        scriptNames: (document.quickActions || [])
          .filter((action) => !action.patch)
          .map((action) => action.key),
      }),
    }
  },
})
const isCustomizing = computed(() => customize.state.isOpen)
const customizeStatus = computed(() => {
  const count = customize.changeCount.value
  if (!count) return __('Everyone on this site sees this layout')
  return count === 1
    ? __('1 unsaved change')
    : __('{0} unsaved changes', [count])
})

// In edit mode the tab bar previews a tab: one the page shows, or one the
// admin shows again; not one that shows only on other records.
const previewTab = ref('')
const previewTabs = computed(() => {
  const list = customize.state.tabs
  if (!list) return []
  const placed = list.placed
    .filter((item) => !list.isConditional(item.name))
    .map((item) => item.name)
  return allTabs.value.filter((tab) => placed.includes(tab.value))
})
const bodyTabs = computed(() =>
  isCustomizing.value ? previewTabs.value : tabs.value,
)
const shownTab = computed({
  get: () => (isCustomizing.value ? previewTab.value : activeTab.value),
  set: (tab) => {
    if (isCustomizing.value) previewTab.value = tab
    else activeTab.value = tab
  },
})
const previewLabel = computed(() => {
  const tab = previewTabs.value.find((tab) => tab.value === previewTab.value)
  return tab ? __(tab.label) : ''
})
watch(isCustomizing, (isOpen) => {
  if (isOpen) setPreviewTab(activeTab.value)
})
// a tab the admin hides gives the preview to the first one left
watch(previewTabs, (tabs) => {
  if (
    isCustomizing.value &&
    !tabs.some((tab) => tab.value === previewTab.value)
  )
    previewTab.value = tabs[0]?.value || ''
})

function setPreviewTab(name) {
  const tabs = previewTabs.value
  previewTab.value = tabs.some((tab) => tab.value === name)
    ? name
    : previewTab.value || tabs[0]?.value || ''
}

// the sections the edit mode draws as the panel does: those this record
// shows, and those the site hid, which it would
const customizeSections = computed(() => {
  const list = customize.state.panelSections
  if (!list) return {}
  return Object.fromEntries(
    allPanelSections.value
      .filter((section) => !list.isConditional(section.name))
      .map((section) => [section.name, toLinkedListPanel(section)]),
  )
})

// the Details tab reads its layout from this shared, cached resource
function onDetailsLayoutSaved() {
  getCachedResource(['DataFields', doctype])?.reload()
  document.reload()
}

// every quick action, those this record does not show too, in the scripts' order
const allQuickActions = computed(() =>
  orderByName(
    addScriptQuickActions(
      getPanelQuickActions({
        canAttach: !lockReason.value,
        canPrint: Boolean(permissions.data?.permissions?.print),
        canTask: hasTabAction('tasks'),
        canNote: hasTabAction('notes'),
      }),
      document.quickActions,
      { withHidden: true },
    ),
    document.quickActionOrder,
  ),
)
const quickActions = computed(() =>
  allQuickActions.value.filter((action) => action.isShown),
)
// the composer's pill shows at the foot of Activity, Emails and Comments
const COMPOSER_TABS = ['activity', 'emails', 'comments']
const isComposerTab = computed(() => COMPOSER_TABS.includes(activeTab.value))
const composer = useTemplateRef('composer')
const composerInset = ref(0)

// a script tab's action runs itself; a built-in one is a quick action's key
function runTabAction(action) {
  if (typeof action.run === 'function') action.run()
  else runQuickAction(action.key)
}

// a script's component writes to an address from the composer, as a phone's does
provide('writeRecordEmail', (address) => runQuickAction('email', address))

// `to` is an email's recipient, as when a contact's email is sent from the panel
function runQuickAction(key, to) {
  if (runScriptQuickAction(document.quickActions, key)) return
  if (openActivityForm(key, doctype, name)) return
  if (key === 'email' || key === 'comment') {
    if (!isComposerTab.value) activeTab.value = 'activity'
    composer.value.open(key, to)
  }
  if (key === 'attach') showFilesUploader.value = true
  if (key === 'print') window.open(getPrintViewUrl(doctype, name), '_blank')
  if (key === 'copyLink') copyRecordUrl()
}

function copyRecordUrl() {
  copyText(window.location.href.split('#')[0], __('Link copied'))
}

async function copyText(text, message) {
  await navigator.clipboard.writeText(text)
  toast.success(message)
}

function openInDesk() {
  window.open(
    // Desk's own slug rule
    `/app/${doctype.toLowerCase().replace(/ /g, '-')}/${encodeURIComponent(name)}`,
    '_blank',
  )
}

// Quick Entry starts from this record's values; the copy opens once created
function duplicate() {
  const values = getDuplicateValues(
    meta.value,
    document.doc,
    (childDoctype) => getMeta(childDoctype).doctypeMeta.value,
  )
  createDocument(doctype, values, null, (created) => {
    if (created?.name) router.push(getDoctypeRoute(doctype, created.name))
  })
}

// A phone confirms in a sheet; records that others link to still need the
// unlink choices of the delete dialog.
const showDeleteSheet = ref(false)
const deleting = ref(false)

// links from a cache or a load still running may be out of date
async function confirmDelete() {
  if (linkedRecords.loading || !linkedRecords.fetched) {
    await linkedRecords.reload()
  }
  if (linkedRecords.data?.length) showDeleteModal.value = true
  else showDeleteSheet.value = true
}

async function deleteRecord() {
  deleting.value = true
  try {
    await deleteDocument(doctype, name)
  } catch (error) {
    toast.error(error.messages?.[0] || __('Could not delete this record'))
    return
  } finally {
    deleting.value = false
  }
  showDeleteSheet.value = false
  toast.success(__('{0} deleted successfully', [title.value]))
  router.push(getDoctypeRoute(doctype, null, listView))
}

function refreshRelated() {
  return Promise.allSettled([
    timeline.reload(),
    linkedRecords.reload(),
    ...reloadLinkedLists(),
  ])
}

// a header component emits `reload` when it changed the record or what links
// to it; the record reloads only while nothing is unsaved, as on doc_update
function reloadRecord() {
  const reloads = [refreshRelated()]
  if (!document.isDirty) reloads.push(document.reload())
  return Promise.allSettled(reloads)
}

const isMac = navigator.userAgent.includes('Mac')

// a phone saves from its own Discard / Save bar
const { save } = useRecordSave(document, {
  // a deleted record has nothing left to save
  isActive: () =>
    !isPhone.value &&
    state.value === 'loaded' &&
    !isCustomizing.value &&
    !isDocumentDeleted(doctype, name),
  getTitle: () => title.value,
})

function saveField(fieldname, value) {
  document.doc[fieldname] = value
  document.save.submit()
}

// a script's status hook runs first, as on a Details change, and may stop it
async function setStatus(status) {
  const runHook = (value) => triggerOnChange('status', value)
  if (await applyStatusChange(document.doc, status, runHook)) {
    document.save.submit()
  }
}

// as the Lead and Deal pages do: the list shows the record as read
const { markVisited } = useVisitedRecords(doctype)
const isLoaded = computed(() => state.value === 'loaded')
watch(
  isLoaded,
  (loaded) => {
    const { track_seen, track_views } = meta.value || {}
    if (loaded && (track_seen || track_views)) markVisited(name)
  },
  { immediate: true },
)

// the palette names a tab by `name` and shows its label as is; a phone opens
// Details from its quick actions, as a sheet
const paletteTabs = computed(() =>
  tabs.value
    .filter((tab) => !(isPhone.value && tab.value === 'details'))
    .map((tab) => ({ ...tab, name: tab.value, label: __(tab.label) })),
)
const statusControl = useTemplateRef('statusControl')
const phonePage = useTemplateRef('phonePage')

useCommandPaletteContext(() =>
  state.value === 'loaded' ? genericRecordCommands(paletteContext()) : [],
)

// a phone has its own quick actions and composer
function paletteContext() {
  const phone = isPhone.value ? phonePage.value : null
  const runAction = phone?.runQuickAction || runQuickAction
  const canEmail = hasEmail(meta.value)
  return {
    group: getDoctypeNoun(doctype),
    doctype,
    docname: name,
    scriptContext: {
      doctype,
      docname: name,
      doc: document.doc,
      isPhone: isPhone.value,
      writeEmail: canEmail ? (to) => runAction('email', to) : null,
      reload: reloadRecord,
    },
    status: {
      options: recordStatus.options.value,
      current: document.doc.status,
      canSet:
        recordStatus.kind.value === 'status' &&
        getCanSetStatus(meta.value, Boolean(lockReason.value)),
      set: setStatus,
    },
    nextActions: statusControl.value?.nextActions || [],
    save: document.isDirty && !lockReason.value ? saveFromPalette : null,
    headerButtons: [...primaryButtons.value, ...headerButtons.value],
    headerComponents: headerComponents.value,
    quickActions: phone?.quickActions || quickActions.value,
    runQuickAction: runAction,
    image: getPaletteImage(),
    assignees,
    canAssign: Boolean(permissions.data?.permissions?.write),
    share: permissions.data?.permissions?.share ? share : null,
    sections: isPhone.value ? panelSections.value : savedPanelSections.value,
    getLinkedList: (linkedList) => getLinkedList(linkedList, name),
    onLinked: refreshRelated,
    tabs: paletteTabs,
    changeTabTo: (tab) => (activeTab.value = tab),
    runTabAction: phone?.runTabAction || runTabAction,
    logCall:
      canAdd.value.logCall && document.activityTabs?.includes('calls')
        ? () => openActivityForm('logCall', doctype, name)
        : null,
    insertEmailTemplate: canEmail ? () => insertEmailTemplate(runAction) : null,
    menuActions: moreActions.value,
  }
}

function saveFromPalette() {
  return isPhone.value ? document.save.submit() : save()
}

function getPaletteImage() {
  if (!getCanChangeImage(meta.value, Boolean(lockReason.value))) return null
  const fieldname = meta.value.image_field
  return {
    hasImage: Boolean(document.doc[fieldname]),
    change: async () => {
      const url = await pickImage()
      if (url) saveField(fieldname, url)
    },
    remove: () => saveField(fieldname, null),
  }
}

function share() {
  openShareDialog({
    doctype,
    name,
    meta: meta.value,
    title: title.value,
    onChange: () => timeline.reload(),
  })
}

async function insertEmailTemplate(runAction) {
  runAction('email')
  await openEmailTemplatePicker(doctype, name)
}

const router = useRouter()

useSetupFormScripts(document, scripts, () => ({
  $dialog,
  $socket,
  router,
  updateField: createUpdateField(document, refreshRelated),
  deleteDoc: () => (showDeleteModal.value = true),
  call,
  isPhone: readonly(isPhone),
}))
</script>
