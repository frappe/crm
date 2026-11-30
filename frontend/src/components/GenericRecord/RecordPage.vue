<template>
  <LayoutHeader v-if="!isPhone">
    <template #left-header>
      <Breadcrumbs :items="breadcrumbs" />
    </template>
    <template v-if="state === 'loaded'" #right-header>
      <CustomActions v-if="headerActions.length" :actions="headerActions" />
      <RecordStatus
        :meta="meta"
        :doc="document.doc"
        :permissions="permissions.data?.permissions || {}"
        :isDirty="document.isDirty"
        :isLocked="Boolean(lockReason)"
        :statuses="statuses"
        @setStatus="(status) => saveField('status', status)"
        @changed="document.reload()"
      />
      <Dropdown :options="moreActions" align="end">
        <Button icon="lucide-ellipsis" :label="__('More actions')" />
      </Dropdown>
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
    v-model:activeTab="activeTab"
    :doctype="doctype"
    :name="name"
    :meta="meta"
    :title="title"
    :tabs="tabs"
    :areTabsReady="areTabsReady"
    :panelSections="panelSections"
    :lockReason="lockReason"
    :canEmail="hasEmail(meta)"
    :canDuplicate="Boolean(permissions.data?.permissions?.create)"
    :canDelete="canDelete"
    :headerActions="headerActions"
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
  >
    <template #status>
      <RecordStatus
        :meta="meta"
        :doc="document.doc"
        :permissions="permissions.data?.permissions || {}"
        :isDirty="document.isDirty"
        :isLocked="Boolean(lockReason)"
        :statuses="statuses"
        @setStatus="(status) => saveField('status', status)"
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
      <!-- held until the scripts ran, so their tabs and tabOrder never make the tabs jump -->
      <div v-if="!areTabsReady" class="flex-1">
        <div class="h-[45px] border-b" />
      </div>
      <Tabs
        v-else
        v-model="activeTab"
        as="div"
        :tabs="tabs"
        class="flex flex-1 flex-col overflow-hidden [&_[role='tablist']]:gap-7.5 [&_[role='tablist']]:px-5 [&_[role='tablist']::-webkit-scrollbar]:h-0 [&_[role='tablist']]:min-h-[45px] [&>[role='tabpanel']:not([hidden])]:flex [&>[role='tabpanel']:not([hidden])]:grow [&>[data-slot=tab-list]]:overflow-x-auto [&_[data-slot=tab-indicator]]:translate-y-0 [&>[data-slot=tab-panel]]:min-h-0 [&>[data-slot=tab-panel]]:flex-col [&>[data-slot=tab-panel]]:overflow-auto"
      >
        <template #tab-label="{ tab }">{{ __(tab.label) }}</template>
        <template #tab-suffix="{ tab, active }">
          <Badge
            v-if="tab.count"
            :class="[active ? 'bg-surface-gray-10' : 'bg-gray-600']"
            variant="solid"
            theme="gray"
            size="sm"
          >
            {{ tab.count }}
          </Badge>
        </template>
        <template #tab-panel="{ tab }">
          <component
            :is="tab.component"
            v-if="tab.component"
            v-bind="getScriptProps(tab, 'tab')"
          />
          <div
            v-else-if="tab.value === 'details'"
            class="flex h-full min-h-0 flex-col px-3 sm:px-10"
          >
            <DataFields :doctype="doctype" :docname="name" />
          </div>
          <AttachmentsTab
            v-else-if="tab.value === 'attachments'"
            :key="attachmentsVersion"
            :doctype="doctype"
            :docname="name"
            :canUpload="!lockReason"
          />
          <ConnectionsTab
            v-else-if="tab.value === 'connections'"
            :groups="connections"
          />
          <RecordTimeline
            v-else
            v-model:doc="document.doc"
            :doctype="doctype"
            :activities="getTabActivities(tab)"
            :loading="timeline.loading"
            :paginate="tab.value === 'activity' ? paginate : null"
            :composer="['activity', 'emails', 'comments'].includes(tab.value)"
            :canEmail="hasEmail(meta)"
            :emptyLabel="tab.label"
            @reload="timeline.reload()"
          />
        </template>
      </Tabs>
      <Resizer
        side="right"
        :defaultWidth="380"
        class="flex h-full flex-col overflow-hidden border-l"
      >
        <div class="border-b">
          <RecordSummary
            :meta="meta"
            :doc="document.doc"
            :title="title"
            :name="name"
            :isReadOnly="Boolean(lockReason)"
            @setImage="(url) => saveField(meta.image_field, url)"
            @attach="showFilesUploader = true"
          />
        </div>
        <div
          v-if="sections.data"
          class="flex flex-1 flex-col justify-between overflow-hidden"
        >
          <SidePanelLayout
            :sections="panelSections"
            :doctype="doctype"
            :docname="name"
            @reload="sections.reload"
          >
            <template #default="{ section }">
              <component
                :is="section.component"
                v-if="section.component"
                v-bind="getScriptProps(section, 'section')"
              />
            </template>
          </SidePanelLayout>
        </div>
      </Resizer>
    </div>
  </div>
  <FilesUploader
    v-model="showFilesUploader"
    :doctype="doctype"
    :docname="name"
    @after="showAttachments"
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
  <DeleteLinkedDocModal
    v-if="showDeleteModal"
    v-model="showDeleteModal"
    :doctype="doctype"
    :docname="name"
    :title="title !== name ? title : null"
    :route="getDoctypeRoute(doctype)"
  />
</template>

<script setup>
import CustomActions from '@/components/CustomActions.vue'
import DataFields from '@/components/Activities/DataFields.vue'
import DeleteLinkedDocModal from '@/components/DeleteLinkedDocModal.vue'
import ErrorPage from '@/components/ErrorPage.vue'
import FilesUploader from '@/components/FilesUploader/FilesUploader.vue'
import AttachmentsTab from '@/components/GenericRecord/AttachmentsTab.vue'
import ConflictBanner from '@/components/GenericRecord/ConflictBanner.vue'
import ConnectionsTab from '@/components/GenericRecord/ConnectionsTab.vue'
import LinkedListTab from '@/components/GenericRecord/LinkedListTab.vue'
import ConfirmSheet from '@/components/GenericRecord/phone/ConfirmSheet.vue'
import RecordHeaderPhone from '@/components/GenericRecord/phone/RecordHeaderPhone.vue'
import RecordPagePhone from '@/components/GenericRecord/phone/RecordPagePhone.vue'
import RecordStatus from '@/components/GenericRecord/RecordStatus.vue'
import RecordSummary from '@/components/GenericRecord/RecordSummary.vue'
import RecordTimeline from '@/components/GenericRecord/RecordTimeline.vue'
import LayoutHeader from '@/components/LayoutHeader.vue'
import Resizer from '@/components/Resizer.vue'
import SidePanelLayout from '@/components/SidePanelLayout.vue'
import { createDocument } from '@/composables/document'
import { isPhone } from '@/composables/phone'
import { useHidePhoneBar } from '@/composables/phoneShell'
import { deleteDocument, useDocument } from '@/data/document'
import { useLinkedLists } from '@/data/linkedList'
import { subscribeToDoc } from '@framework/ui/socket'
import { useRecordActivities } from '@/data/recordActivities'
import { useRecordLocks } from '@/data/recordLocks'
import { getSettings } from '@/stores/settings'
import { globalStore } from '@/stores/global'
import { getMeta } from '@/stores/meta'
import { setupCustomizations } from '@/utils'
import { getDoctypeRoute } from '@/utils/doctypeRoutes'
import { mergeFormTabs } from '@/utils/formTabs'
import {
  mergePanelSections,
  orderTabs,
  toLinkedListTab,
} from '@/utils/pageExtensions'
import {
  getRecordTabs,
  getRecordTitle,
  groupConnections,
  hasEmail,
} from '@/utils/recordPage'
import { getDuplicateValues } from '@/utils/recordPagePhone'
import {
  Badge,
  Breadcrumbs,
  Dropdown,
  Tabs,
  call,
  createResource,
  toast,
  usePageMeta,
} from 'frappe-ui'
import { computed, onBeforeUnmount, onMounted, readonly, ref, watch } from 'vue'
import { useRouter } from 'vue-router'

const props = defineProps({
  doctype: { type: String, required: true },
  name: { type: String, required: true },
})

// the router remounts the page for another record, so these stay fixed
const { doctype, name } = props

const { doctypeMeta: meta } = getMeta(doctype)
const { document, permissions, scripts } = useDocument(doctype, name, {
  checkModified: true,
})
// a record cached from an earlier visit missed saves made since
if (document.doc && !document.isDirty) document.reload()
const { lockReason } = useRecordLocks(document, meta, permissions)

const state = computed(() => {
  const errorType = document.get.error?.exc_type
  if (errorType === 'PermissionError') return 'not-permitted'
  if (errorType === 'DoesNotExistError') return 'not-found'
  if (document.get.error) return 'error'
  return document.doc && meta.value ? 'loaded' : 'loading'
})

// a phone record page has its own actions at the foot, where the bottom bar was
useHidePhoneBar(() => ['loading', 'loaded'].includes(state.value))

const title = computed(() => getRecordTitle(meta.value, document.doc, name))
const breadcrumbs = computed(() => [
  { label: __(doctype), route: getDoctypeRoute(doctype) },
  { label: title.value, route: getDoctypeRoute(doctype, name) },
])

const { brand } = getSettings()
usePageMeta(() => ({ title: title.value, icon: brand.favicon }))

const sections = createResource({
  url: 'crm.fcrm.doctype.crm_fields_layout.crm_fields_layout.get_sidepanel_sections',
  cache: ['sidePanelSections', doctype],
  params: { doctype },
  auto: true,
})

const { $dialog, $socket } = globalStore()
const { timeline, paginate } = useRecordActivities(doctype, name, $socket)

const linkedRecords = createResource({
  url: 'crm.api.record.get_linked_records',
  method: 'GET',
  params: { doctype, name },
  cache: ['LinkedRecords', doctype, name],
  auto: true,
})

const connections = computed(() =>
  groupConnections(linkedRecords.data || [], getDoctypeRoute),
)

// a script that never finishes gets the old jump, not a page without tabs
const SCRIPTS_WAIT_MS = 3000
const hasWaitedForScripts = ref(false)
const scriptsWait = setTimeout(
  () => (hasWaitedForScripts.value = true),
  SCRIPTS_WAIT_MS,
)
onBeforeUnmount(() => clearTimeout(scriptsWait))
const areTabsReady = computed(
  () => Boolean(document.scriptsLoaded) || hasWaitedForScripts.value,
)
// the first tab, Activity unless a script's tabOrder moved another ahead, until the user picks one
const pickedTab = ref(null)
const activeTab = computed({
  get: () => pickedTab.value || tabs.value[0]?.value,
  set: (value) => (pickedTab.value = value),
})
const sortedActivities = computed(() =>
  [...(timeline.data || [])].sort((a, b) =>
    (a.timestamp || '').localeCompare(b.timestamp || ''),
  ),
)
// the page's tabs with the scripts' tabs and tab order applied
const tabs = computed(() => {
  const builtIn = getRecordTabs({
    meta: meta.value,
    activities: sortedActivities.value,
    connections: connections.value,
  }).map((tab) => ({ ...tab, name: tab.label }))
  const scriptTabs = (document.tabs || []).map((tab) =>
    withIconLeft(toLinkedListTab(tab, LinkedListTab, name)),
  )
  const merged = mergeFormTabs(builtIn, scriptTabs)
  return orderTabs(merged, document.tabOrder).map((tab) => ({
    ...tab,
    count: getTabCount(tab),
  }))
})

// script tabs name their icon `icon`, as on the built-in pages
function withIconLeft(tab) {
  return tab?.icon && !tab.iconLeft ? { ...tab, iconLeft: tab.icon } : tab
}

// a linkedList tab's records load once per visit, for its count and its body
const { getLinkedList } = useLinkedLists()

function getTabCount(tab) {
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

const headerActions = computed(() => [
  ...(document._actions || []),
  ...(document.actions || []),
])
// a class script's statuses win over an old setupForm script's
const statuses = computed(() =>
  document.statuses?.length ? document.statuses : document._statuses || [],
)
const panelSections = computed(() =>
  mergePanelSections(sections.data || [], document.panelSections),
)

function getTabActivities(tab) {
  if (!tab.type) return sortedActivities.value
  return sortedActivities.value.filter((row) => row.type === tab.type)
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
const moreActions = computed(() =>
  [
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
  router.push(getDoctypeRoute(doctype))
}

function refreshRelated() {
  return Promise.allSettled([timeline.reload(), linkedRecords.reload()])
}

function saveField(fieldname, value) {
  document.doc[fieldname] = value
  document.save.submit()
}

const router = useRouter()

watch(
  () => document.doc && scripts?.data,
  async () => {
    if (!scripts?.data?.length || document._actions) return
    const customizations = await setupCustomizations(scripts.data, {
      doc: document.doc,
      $dialog,
      $socket,
      router,
      updateField: (values) => {
        Object.assign(document.doc, values)
        return document.save.submit()
      },
      deleteDoc: () => (showDeleteModal.value = true),
      call,
      isPhone: readonly(isPhone),
    })
    document._actions = customizations.actions || []
    document._statuses = customizations.statuses || []
  },
)
</script>
