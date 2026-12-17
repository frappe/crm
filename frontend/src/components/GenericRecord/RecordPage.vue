<template>
  <LayoutHeader v-if="!isPhone" :menuGroups="headerMenuGroups">
    <template #left-header>
      <div v-if="isCustomizing" class="flex min-w-0 items-center gap-3">
        <ViewBreadcrumbs
          :label="getDoctypeLabel(doctype)"
          :route="getDoctypeRoute(doctype)"
        >
          <span class="truncate px-1 py-1 text-lg-medium text-ink-gray-9">
            {{ __('Arrange page') }}
          </span>
        </ViewBreadcrumbs>
        <ArrangeScopeSwitch
          v-if="customize.canChooseScope()"
          :scope="customize.state.scope"
          :disabled="customize.state.isLoading || customize.state.isSaving"
          @update:scope="customize.setScope"
        />
        <span v-if="customizeStatus" class="truncate text-base text-ink-gray-5">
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
        variant="subtle"
        :label="
          customize.state.scope === 'me'
            ? __('Reset to team layout')
            : __('Reset to default')
        "
        :disabled="!customize.state.hasLayout || customize.state.isSaving"
        :tooltip="resetTooltip"
        @click="customize.reset"
      />
      <Button :label="__('Cancel')" @click="customize.cancel()" />
      <Button
        variant="solid"
        :label="__('Save')"
        :disabled="!customize.isDirty.value"
        :loading="customize.state.isSaving"
        @click="customize.save"
      />
    </template>
    <template v-else-if="state === 'loaded'" #right-header>
      <!-- one ⋯: a script's menus and buttons that do not fit, then the page's own.
           It takes the header's free space, so components after it stay on the right -->
      <CustomActions
        ref="headerActions"
        v-model:menuOpen="moreMenuOpen"
        :actions="headerButtons"
        :menuActions="moreActions"
      />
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
    :showPeople="isPanelSectionOn(document.panelSections, 'people')"
    :canResetLayout="customize.hasOwnLayout.value"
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
    @resetLayout="customize.resetOwn"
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
          :modelValue="isCustomizing ? previewTab : activeTab"
          as="div"
          class="flex flex-1 flex-col overflow-hidden [&>[role='tabpanel']:not([hidden])]:flex [&>[role='tabpanel']:not([hidden])]:grow [&>[data-slot=tab-panel]]:min-h-0 [&>[data-slot=tab-panel]]:flex-col [&>[data-slot=tab-panel]]:overflow-auto"
          @update:modelValue="(tab) => isCustomizing || (activeTab = tab)"
          @scroll.capture="
            (event) => isCustomizing || onScroll(event, activeTab)
          "
        >
          <template v-if="isCustomizing">
            <CustomizeTabBar
              v-model:selected="previewTab"
              :list="customize.state.tabs"
              :scope="customize.state.scope"
              :editFields="
                canEditFields() ? () => openCustomizeDialog('Details') : null
              "
            />
            <CustomizeNotices :notices="customize.notices.value" />
            <p
              v-if="customize.footnote.value"
              class="px-5 pt-3 text-p-sm text-ink-gray-5"
            >
              {{ customize.footnote.value }}
            </p>
            <!-- the selected tab's content shows under the bar, inert; one this
                 record does not show has none -->
            <p
              v-if="!tabs.some((tab) => tab.value === previewTab)"
              class="px-5 pt-4 text-base text-ink-gray-5"
            >
              {{ __('Not on this record') }}
            </p>
          </template>
          <RecordTabBar
            v-else
            :tabs="tabs"
            :activeTab="activeTab"
            :getMenuGroups="getTabMenuGroups"
          >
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
          <TabPanel
            v-for="tab in tabs"
            :key="tab.value"
            :value="tab.value"
            :inert="isCustomizing || undefined"
            :class="isCustomizing && 'select-none opacity-60'"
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
              <!-- empty space in the tab runs its action, Upload -->
              <ActionContextMenu
                v-else-if="tab.value === 'attachments'"
                :groups="getTabBodyMenuGroups(tab)"
              >
                <AttachmentsTab
                  :key="attachmentsVersion"
                  :doctype="doctype"
                  :docname="name"
                  :action="tab.action"
                  @runAction="runTabAction"
                />
              </ActionContextMenu>
              <ConnectionsTab v-else :groups="connections" />
            </div>
            <!-- space under the form: the Details tab's menu; its fields and
                 sections have their own (CrmFormLayout) -->
            <ActionContextMenu
              v-else-if="tab.value === 'details'"
              :groups="getTabMenuGroups(tab)"
            >
              <DataFields
                flat
                class="min-w-0 grow"
                :doctype="doctype"
                :docname="name"
              />
            </ActionContextMenu>
            <!-- empty space between and below the rows: the tab's own actions -->
            <ActionContextMenu v-else :groups="getTabBodyMenuGroups(tab)">
              <RecordTimeline
                :doctype="doctype"
                :name="name"
                :timelineRows="document.timelineRows"
                :activities="getTabActivities(tab)"
                :pinnedLast="tab.pinnedLast"
                :allActivities="sortedActivities"
                :loading="timeline.loading"
                :paginate="PAGED_TABS.includes(tab.value) ? paginate : null"
                :tab="tab.value"
                :label="tab.label"
                :icon="tab.iconLeft"
                :action="tab.action"
                :bottomInset="
                  COMPOSER_TABS.includes(tab.value) ? composerInset : 0
                "
                @runAction="runTabAction"
              />
            </ActionContextMenu>
          </TabPanel>
        </Tabs>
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
        ref="recordPanel"
        :doctype="doctype"
        :name="name"
        :meta="meta"
        :title="title"
        :subtitle="subtitle"
        :isReadOnly="Boolean(lockReason)"
        :actions="quickActions"
        :sections="
          sections.data
            ? savedPanelSections
            : savedPanelSections.filter((section) => section.sticky)
        "
        :getScriptProps="getScriptProps"
        :isCustomizing="isCustomizing"
        @run="runQuickAction"
        @setImage="(url) => saveField(meta.image_field, url)"
        @reloadSections="sections.reload()"
      >
        <template #customizeActions>
          <CustomizeQuickActions
            :list="customize.state.quickActions"
            :actions="allQuickActions"
            :scope="customize.state.scope"
          />
        </template>
        <template #customize>
          <CustomizePanelList
            :list="customize.state.panelSections"
            :scope="customize.state.scope"
            :editFields="
              canEditFields() ? () => openCustomizeDialog('Side Panel') : null
            "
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
  <FieldFinder
    v-if="!isPhone"
    :label="__('Find a field')"
    :getGroups="finder.getGroups"
    :enabled="areRecordKeysOn()"
    @pick="finder.pick"
  />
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
  <PageScriptsDialog
    v-if="showPageScripts"
    v-model="showPageScripts"
    :doctype="doctype"
    :initialScript="pageScriptToOpen"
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
import ArrangeScopeSwitch from '@/components/GenericRecord/customize/ArrangeScopeSwitch.vue'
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
import { getPageSchema } from '@/pageScripts/schema'
import {
  customizeRequest,
  openCustomizeDialog as openCustomize,
  useLayoutSaved,
} from '@/components/CustomizeDialog/customizeDialog'
import { parseCustomizeHash } from '@/components/CustomizeDialog/customizeHash'
import { rowPartKey } from '@/components/CustomizeDialog/parts'
import { OPEN_CUSTOMIZE_DIALOG } from '@/components/CustomizeDialog/keys'
import CustomActions from '@/components/CustomActions.vue'
import ActionContextMenu from '@/components/ContextMenu/ActionContextMenu.vue'
import {
  RECORD_MENU,
  fromMenuOptions,
  getTabActionItems,
  groupsOf,
  getTabGroups,
} from '@/components/ContextMenu/recordMenu'
import { getLinkedListItems } from '@/components/GenericRecord/linkedListActions'
import ViewBreadcrumbs from '@/components/ViewBreadcrumbs.vue'
import { getDoctypePageItem } from '@/components/DoctypePage/doctypePageEntry'
import { getViewCrumb } from '@/composables/genericViewMenu'
import { getListViewOrigin } from '@/composables/listRecordRoute'
import DataFields from '@/components/Activities/DataFields.vue'
import {
  getBodyButtons,
  getOverviewTab,
  getRecordBodyProps,
  placeHeaderItems,
  withoutPlacedItems,
} from '@/utils/recordBody'
import RecordBodyOutlet, {
  RECORD_BODY_TARGET,
} from '@/components/GenericRecord/RecordBodyOutlet.vue'
import { getRecordFileBody } from '@/data/script'
import { useRecordBodyData } from '@/data/recordBodyData'
import DeleteLinkedDocModal from '@/components/DeleteLinkedDocModal.vue'
import ErrorPage from '@/components/ErrorPage.vue'
import { paletteSaveToOpen } from '@/components/PageScripts/paletteSave'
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
import FieldFinder from '@/components/FieldFinder.vue'
import { useRecordFieldFinder } from '@/components/GenericRecord/fieldFinder/useRecordFieldFinder'
import { openFieldFinder } from '@/composables/fieldFinder'
import RecordStatus from '@/components/GenericRecord/RecordStatus.vue'
import RecordTabAction from '@/components/GenericRecord/RecordTabAction.vue'
import RecordTabBar from '@/components/GenericRecord/RecordTabBar.vue'
import RecordTimeline from '@/components/GenericRecord/RecordTimeline.vue'
import RecordPeople from '@/components/GenericRecord/people/RecordPeople.vue'
import SLAGlanceRow from '@/components/SLAGlanceRow.vue'
import SLASection from '@/components/SLASection.vue'
import LayoutHeader from '@/components/LayoutHeader.vue'
import { createDocument } from '@/composables/document'
import { isPhone } from '@/composables/phone'
import { getSlaStatusCommands } from '@/composables/slaStatus'
import { useHidePhoneBar } from '@/composables/phoneShell'
import { useRecordSave } from '@/composables/recordSave'
import { useRecordKeys } from '@/composables/recordKeys'
import {
  provideAssignPicker,
  useRecordPeople,
} from '@/composables/recordPeople'
import { useShortcut } from '@/composables/useKeyboardShortcuts'
import { createFromList } from '@/utils/createRecord'
import { SHORTCUTS } from '@/utils/shortcuts'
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
import {
  openActivityForm,
  PAGED_TABS,
  useRecordActivities,
} from '@/data/recordActivities'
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
import { applyFieldsBlock } from '@/utils/fieldsBlock'
import { mergeFormTabs } from '@/utils/formTabs'
import {
  addScriptQuickActions,
  canAddExisting,
  getLinkedListDoctypes,
  getPanelLinkedListTabs,
  isFieldSection,
  isPanelSectionOn,
  mergePanelSections,
  orderByName,
  runScriptQuickAction,
  splitHeaderItems,
  toLinkedListTab,
  withNameFirst,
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
  dialog,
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
const route = useRoute()
const router = useRouter()
const listView = getListViewOrigin(route.query)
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
  getBodyButtons(
    placeHeaderItems(
      bodyHeader.value,
      getHeaderItems(document),
      document.body?.header,
      {
        hasData: Boolean(bodyData.data.value) && !bodyData.isPartial.value,
      },
    ),
    isPhone.value,
  ),
)

const { brand } = getSettings()
usePageMeta(() => ({ title: title.value, icon: brand.favicon }))

const sections = createResource({
  url: 'crm.api.record.ui.get_sidepanel_sections',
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
// Assigned to and Shared with: a desktop's first side panel section, kept at
// the top; a phone draws them under its card (RecordPeoplePhone)
const peopleSection = computed(() => ({
  name: 'people',
  label: '',
  rows: true,
  sticky: true,
  component: markRaw(RecordPeople),
  props: {
    name,
    meta: meta.value,
    title: title.value,
    onChanged: () => timeline.reload(),
  },
}))
// a record with an SLA shows it at the top of the side panel, under People,
// as the Lead and Deal pages did, and as a glance row on a phone
const slaSection = computed(() => ({
  name: 'sla',
  label: '',
  title: 'SLA',
  phone: 'glance',
  rows: true,
  sticky: true,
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
const panelSections = computed(() => {
  const { items, order } = scriptPanelSections.value
  return orderByName(
    mergePanelSections(
      [...slaSections.value, ...(sections.data || [])],
      items.filter((s) => !s?.linkedList),
    ),
    order,
  )
})
// the scripts' panel sections and order with the field sections as one block
const scriptPanelSections = computed(() =>
  applyFieldsBlock(
    document.panelSections,
    document.panelSectionOrder,
    (sections.data || [])
      .filter((section) => isFieldSection(section))
      .map((section) => section.name),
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
  splitHeaderItems(
    withoutPlacedItems(
      [...(document._actions || []), ...getHeaderItems(document)],
      document.body?.header,
    ),
  ),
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
// Details sheet still leads with the default ones. People, SLA, then
// Connections, come first unless a script's panelSectionOrder moves them;
// People stays first until an order names it. Those this record does not
// show stay with `isShown: false`, as the Arrange page lists them.
const allPanelSections = computed(() =>
  orderByName(
    mergePanelSections(
      [
        peopleSection.value,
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
      scriptPanelSections.value.items,
      { linkedListComponent: LinkedListPanel, docname: name, withHidden: true },
    ),
    withNameFirst(scriptPanelSections.value.order, 'people'),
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
const { users, isAdmin, isManager } = usersStore()
const showPageScripts = ref(false)
// the script the dialog opens on, from an Arrange page notice
const pageScriptToOpen = ref(null)
watch(showPageScripts, (isShown) => isShown || (pageScriptToOpen.value = null))
// the code editor loads only when the dialog opens
const PageScriptsDialog = defineAsyncComponent(
  () => import('@/components/PageScripts/PageScriptsDialog.vue'),
)
// the Customize dialog on this record, on a part (CustomizeDialog/parts.js),
// with a field or section of it selected: `{ fieldname }` or `{ section }`; a
// row part's `table` is its Table field. Its part is in the page's URL hash.
function openCustomizeDialog(part, selection = null, table = null) {
  openCustomize({
    doctype: props.doctype,
    docname: props.name,
    doc: document.doc,
    initialPart: part,
    initialSelection: selection,
    table,
    hasAddress: true,
  })
}
provide(OPEN_CUSTOMIZE_DIALOG, openCustomizeDialog)
// a part of this doctype saved anywhere (a create form, a table's gear) shows here
useLayoutSaved().on(
  ({ doctype: saved, part }) =>
    saved === props.doctype && part.type !== 'Grid Row' && onFieldsSaved(),
)

// every user arranges the page for themselves, on a computer; a System
// Manager for the whole site too
function getArrangeItem() {
  if (isPhone.value) return null
  return {
    label: __('Arrange page'),
    icon: 'lucide-panels-top-left',
    onClick: customize.requestOpen,
  }
}
// a manager edits the fields on a computer, in the Customize dialog
const canEditFields = () => isManager() && !isPhone.value

// a link or a reload with "#customize/<part>" opens the dialog once the record
// is in; one who cannot edit fields gets the page and a toast
watch(
  () => state.value === 'loaded' && parseCustomizeHash(route.hash),
  (target) => {
    if (!target || customizeRequest.value) return
    if (!canEditFields()) {
      toast.error(
        isPhone.value
          ? __('Edit fields on a computer')
          : __('You cannot edit the fields of {0}', [getDoctypeNoun(doctype)]),
      )
      return router.replace({ query: route.query, hash: '' })
    }
    openCustomizeDialog(target.part, null, findTable(target.part))
  },
  { immediate: true },
)

// the Table field a row part's link names, for its label and rows
function findTable(partKey) {
  const field = meta.value?.fields?.find(
    (each) =>
      each.fieldtype === 'Table' && rowPartKey(each.options) === partKey,
  )
  return field
    ? { fieldname: field.fieldname, label: field.label, doctype: field.options }
    : null
}

// the right-click menus' share of the page: Arrange page, and an Edit item that
// opens the Customize dialog on what was right-clicked; none while arranging
const recordMenu = {
  arrangeItem: getArrangeItem,
  editItem: (label, part, selection) =>
    canEditFields()
      ? {
          label,
          icon: 'lucide-square-pen',
          onClick: () => openCustomizeDialog(part, selection),
        }
      : null,
  isOn: () => !isCustomizing.value,
}
provide(RECORD_MENU, recordMenu)

// Arrange page, Edit fields and Page scripts share the ⋯ menu's Customize section; each
// keeps its own permission, and the section goes when none is allowed
const customizeMenu = computed(() => {
  const options = [
    getArrangeItem(),
    customize.hasOwnLayout.value && {
      label: __('Reset to team layout'),
      icon: 'lucide-rotate-ccw',
      onClick: confirmResetOwnLayout,
    },
    canEditFields() && {
      label: __('Edit fields'),
      icon: 'lucide-layout-panel-left',
      submenu: [
        {
          label: __('Details'),
          icon: 'lucide-file-text',
          onClick: () => openCustomizeDialog('Details'),
        },
        {
          label: __('Side panel'),
          icon: 'lucide-panel-right',
          onClick: () => openCustomizeDialog('Side Panel'),
        },
      ],
    },
    isAdmin() &&
      !isPhone.value && {
        label: __('Page scripts'),
        icon: 'lucide-code',
        onClick: () => (showPageScripts.value = true),
      },
    getDoctypePageItem(props.doctype, router),
  ].filter(Boolean)
  return options.length > 0 && { group: __('Customize'), options }
})

// "Open in Page scripts" on Flow's approval card in the palette
watch(
  () => paletteSaveToOpen.value?.doctype === props.doctype,
  (isForThisPage) => isForThisPage && (showPageScripts.value = true),
)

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
      shortcut: SHORTCUTS.deleteRecord,
      onClick: () => (showDeleteModal.value = true),
    },
  ].filter(Boolean),
)

// the Arrange page's edit mode: the full tab, side panel and quick action
// lists, before the site hides any, are what it arranges
const customize = useCustomizePage({
  doctype,
  document,
  canOpen: () => !isPhone.value,
  canChooseScope: () => isAdmin(),
  // the notices' Open script, in Page scripts: the System Manager's
  canOpenScript: () => isAdmin(),
  openScript: (name) => {
    pageScriptToOpen.value = name
    showPageScripts.value = true
  },
  // the Connections card is dashed only once this record's connections are known
  isReady: () =>
    state.value === 'loaded' &&
    Boolean(sections.data) &&
    connectionGroups.value !== null &&
    areTabsReady.value &&
    Boolean(users.data?.allUsers),
  getItems: () => {
    const schema = getPageSchema(doctype)
    return {
      tabs: getTabItems(allTabs.value, {
        builtinNames: schema.getBuiltinNames('tabs'),
        scriptNames: (document.tabs || []).map((tab) => tab.name),
      }),
      panelSections: getSectionItems(allPanelSections.value),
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

// a right-click on the header (breadcrumb, title, empty space) opens ⋯'s items
const headerMenuGroups = computed(() =>
  isCustomizing.value
    ? []
    : fromMenuOptions(headerActions.value?.menuOptions || []),
)

// a tab header's menu: its action (Details: Edit details), then Arrange page;
// the tab bar's empty space, Arrange page
function getTabMenuGroups(tab) {
  if (isCustomizing.value) return []
  if (!tab) return groupsOf([getArrangeItem()])
  const linkedListItems = tab.linkedList
    ? getLinkedListItems({
        ...tab.linkedList,
        value: name,
        addExisting: canAddExisting(tab.linkedList),
        linkedList: getLinkedList(tab.linkedList, name),
        onLinked: refreshRelated,
      })
    : []
  return getTabGroups(tab, {
    runAction: runTabAction,
    linkedListItems,
    menu: recordMenu,
  })
}

// empty space in a timeline tab or Attachments: the tab's own actions
function getTabBodyMenuGroups(tab) {
  const items = getTabActionItems(tab, runTabAction)
  return items.length ? [{ items }] : []
}
// the tab Arrange page shows under its tab bar; it opens on the user's own
const previewTab = ref(null)
watch(isCustomizing, (isOpen) => isOpen && (previewTab.value = activeTab.value))
const customizeStatus = computed(() => {
  const count = customize.changeCount.value
  if (!count) return ''
  return count === 1
    ? __('1 unsaved change')
    : __('{0} unsaved changes', [count])
})
const resetTooltip = computed(() => {
  if (customize.state.hasLayout) return ''
  return customize.state.scope === 'me'
    ? __('The page shows the team layout')
    : __('The page shows its default layout')
})

function confirmResetOwnLayout() {
  dialog.confirm({
    title: __('Reset to team layout?'),
    message: __(
      'Your own layout of this page will be removed. The page will show the team layout.',
    ),
    confirmLabel: __('Reset'),
    onConfirm: customize.resetOwn,
  })
}

// the page draws the saved fields at once: the Details tab's shared layout, the side
// panel's sections and the doctype's meta (labels, required) load again
async function onFieldsSaved() {
  getCachedResource(['DataFields', doctype])?.reload()
  getCachedResource(['Meta', doctype])?.reload()
  document.reload()
  // the Arrange page, open under the dialog, counts the side panel's fields
  await sections.reload()
  customize.refreshItems()
}

// every quick action, those this record does not show too, in the scripts' order
const allQuickActions = computed(() =>
  orderByName(
    addScriptQuickActions(
      getPanelQuickActions({
        canEmail: hasEmail(meta.value),
        canAttach: !lockReason.value,
        canPrint: Boolean(permissions.data?.permissions?.print),
        canTask: hasTabAction('tasks'),
        canNote: hasTabAction('notes'),
        canFindField: !isPhone.value,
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
  if (key === 'findField') openFieldFinder()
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

// a phone saves from its own Discard / Save bar; a deleted record has nothing left to save
const isSaveKeyOn = () =>
  !isPhone.value &&
  state.value === 'loaded' &&
  !isCustomizing.value &&
  !isDocumentDeleted(doctype, name)
const { save } = useRecordSave(document, {
  isActive: isSaveKeyOn,
  getTitle: () => title.value,
})

// C makes another record of this type, as its list's Create does; `.` opens ⋯
useShortcut({
  shortcut: SHORTCUTS.create,
  enabled: () => isLoaded.value && canDuplicate.value,
  action: () => createFromList(doctype),
})
const moreMenuOpen = ref(false)
const headerActions = useTemplateRef('headerActions')
useShortcut({
  shortcut: SHORTCUTS.moreMenu,
  enabled: () => Boolean(headerActions.value?.hasMenu),
  action: () => (moreMenuOpen.value = true),
})

// the record's own keys (1 to 9, A, I, S, the quick actions, ⌘⌫, Esc), each
// running what the page offers; a phone has no keys
const assignPickerOpen = provideAssignPicker()
const people = useRecordPeople(doctype, name, {
  onChange: () => timeline.reload(),
})
const me = () => usersStore().getUser('')?.name
const canAssign = () => Boolean(permissions.data?.permissions?.write)
const areRecordKeysOn = () =>
  isLoaded.value && !isCustomizing.value && !isPhone.value
// the palette's rows show the keys that work now
const recordKeys = {
  assign: {
    isOn: () =>
      canAssign() &&
      savedPanelSections.value.some((section) => section.name === 'people'),
    run: () => (assignPickerOpen.value = true),
  },
  assignToMe: {
    isOn: () =>
      canAssign() &&
      Boolean(me()) &&
      !assignees.data?.some((assignee) => assignee.name === me()),
    run: () => people.assign(me()),
  },
  status: {
    isOn: () => Boolean(statusControl.value?.hasPicker),
    run: () => statusControl.value.openPicker(),
  },
  remove: {
    isOn: () => canDelete.value,
    run: () => (showDeleteModal.value = true),
  },
  // as the view crumb leads back; never past unsaved edits or a draft being written
  back: {
    isOn: () => !document.isDirty && !composer.value?.isWriting,
    run: () => router.push(viewCrumb.value?.route || getDoctypeRoute(doctype)),
  },
}
useRecordKeys({
  ...recordKeys,
  isActive: areRecordKeysOn,
  tabs: () => tabs.value,
  openTab: (tab) => (activeTab.value = tab.value),
  actions: () => [
    ...quickActions.value,
    ...tabs.value.map((tab) => tab.action).filter(Boolean),
  ],
  runAction: runTabAction,
})

// ⌘J or "#find-field" finds a field the page shows; FieldFinder's key is
// added after the record's keys, so it wins
const recordPanel = useTemplateRef('recordPanel')
const finder = useRecordFieldFinder({
  doctype,
  record: document,
  getPanelSections: () => savedPanelSections.value,
  hasDetails: () => tabs.value.some((tab) => tab.value === 'details'),
  openDetails: () => (activeTab.value = 'details'),
  expandPanel: () => recordPanel.value?.expand(),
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
    saveShortcut: isSaveKeyOn(),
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
    keys: areRecordKeysOn() ? recordKeys : null,
  }
}

function saveFromPalette() {
  return isPhone.value ? document.save.submit() : save()
}

function getPaletteImage() {
  const isLocked = Boolean(lockReason.value) || isCustomizing.value
  if (!getCanChangeImage(meta.value, isLocked)) return null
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
