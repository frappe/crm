<!-- The generic record page at phone width: back and status in the header, the record's card with its people pills and a script's header components in one row under it, its glance rows, the record's tabs, and its quick actions at the foot. -->
<template>
  <RecordHeaderPhone :doctype="doctype">
    <template #status>
      <slot name="status" />
    </template>
  </RecordHeaderPhone>
  <div class="flex min-h-0 flex-1 flex-col">
    <slot name="banner" />
    <PullToRefresh :onRefresh="refresh" class="min-h-0 flex-1">
      <RecordCardPhone
        :meta="meta"
        :doc="document.doc"
        :title="title"
        :subtitle="subtitle"
        :isReadOnly="Boolean(lockReason)"
        @setImage="(url) => emit('setImage', url)"
      />
      <!-- the people pills, then a script's header components and main action
           (the desktop draws those in its header); when all draw nothing, the
           row goes -->
      <div class="flex flex-wrap items-center gap-2 px-4 pb-3 empty:hidden">
        <RecordPeoplePhone
          v-if="showPeople"
          :doctype="doctype"
          :name="name"
          :meta="meta"
          :title="title"
          @changed="timeline.reload()"
        />
        <component
          :is="item.component"
          v-for="item in headerComponents"
          :key="item.name || item.label"
          v-bind="getScriptProps(item, 'action')"
          @reload="emit('reload')"
        />
        <!-- a script's main action ends the row -->
        <PrimaryAction
          v-for="action in primaryActions"
          :key="action.name || action.label"
          class="ml-auto"
          :action="action"
        />
      </div>
      <GlanceRowsPhone
        :sections="glanceSections"
        :getScriptProps="getScriptProps"
      />
      <div v-if="!areTabsReady" class="h-11 border-y border-outline-gray-1" />
      <RecordTabsPhone
        v-else
        v-model:activeTab="activeTab"
        :doctype="doctype"
        :name="name"
        :tabs="tabs"
        :timeline="timeline"
        :paginate="paginate"
        :getTabActivities="getTabActivities"
        :timelineRows="document.timelineRows"
        :connections="connections"
        :attachmentsVersion="attachmentsVersion"
        :getScriptProps="getScriptProps"
        @created="onRefresh()"
        @run="runTabAction"
      />
    </PullToRefresh>
    <DiscardSaveBar
      v-if="isUnsaved"
      :count="unsavedCount"
      :saving="document.save.loading"
      @discard="discard"
      @save="save"
    />
    <QuickActionsPhone
      v-else
      ref="quickActionsBar"
      :doctype="doctype"
      :name="name"
      :title="title"
      :actions="quickActions"
      :canDuplicate="canDuplicate"
      :canDelete="canDelete"
      :headerActions="headerActions"
      :canResetLayout="canResetLayout"
      @run="runQuickAction"
      @attached="emit('attached')"
      @duplicate="emit('duplicate')"
      @openDesk="emit('openDesk')"
      @resetLayout="emit('resetLayout')"
      @delete="emit('delete')"
    />
  </div>
  <DetailsSheetPhone
    v-model:open="detailsOpen"
    :doctype="doctype"
    :name="name"
    :panelSections="panelSections"
    :isUnsaved="isUnsaved"
    :unsavedCount="unsavedCount"
    :saving="document.save.loading"
    @discard="discard"
    @save="save"
  />
  <ComposerSheetPhone
    ref="composer"
    v-model:doc="document.doc"
    :doctype="doctype"
    @sent="timeline.reload()"
  />
</template>

<script setup>
import DiscardSaveBar from '@/components/DiscardSaveBar.vue'
import PullToRefresh from '@/components/PullToRefresh.vue'
import ComposerSheetPhone from '@/components/GenericRecord/phone/ComposerSheetPhone.vue'
import DetailsSheetPhone from '@/components/GenericRecord/phone/DetailsSheetPhone.vue'
import GlanceRowsPhone from '@/components/GenericRecord/phone/GlanceRowsPhone.vue'
import QuickActionsPhone from '@/components/GenericRecord/phone/QuickActionsPhone.vue'
import RecordCardPhone from '@/components/GenericRecord/phone/RecordCardPhone.vue'
import RecordHeaderPhone from '@/components/GenericRecord/phone/RecordHeaderPhone.vue'
import RecordPeoplePhone from '@/components/GenericRecord/phone/RecordPeoplePhone.vue'
import RecordTabsPhone from '@/components/GenericRecord/phone/RecordTabsPhone.vue'
import PrimaryAction from '@/components/GenericRecord/PrimaryAction.vue'
import { openActivityForm } from '@/data/recordActivities'
import { getWritableChanges } from '@/utils/recordPage'
import { getQuickActions } from '@/utils/recordPagePhone'
import {
  addScriptQuickActions,
  runScriptQuickAction,
} from '@/utils/pageExtensions'
import { computed, provide, ref } from 'vue'
import { useDocument } from '@/data/document'

const props = defineProps({
  doctype: { type: String, required: true },
  name: { type: String, required: true },
  meta: { type: Object, required: true },
  title: { type: String, required: true },
  /** The line under the card's title, such as a record body's. */
  subtitle: { type: String, default: '' },
  tabs: { type: Array, required: true },
  /** False until the record's scripts ran: the tab row waits for their tabs. */
  areTabsReady: { type: Boolean, default: true },
  /** The side panel's field sections, for the Details sheet. */
  panelSections: { type: Array, default: () => [] },
  /** Whether the user has their own layout, so More offers Reset to team layout. */
  canResetLayout: { type: Boolean, default: false },
  /** Whether the people pills show: a page setting may hide the People section. */
  showPeople: { type: Boolean, default: true },
  /** The panel sections drawn as glance rows under the card (splitPhoneSections). */
  glanceSections: { type: Array, default: () => [] },
  lockReason: { type: String, default: null },
  canEmail: { type: Boolean, default: false },
  canDuplicate: { type: Boolean, default: false },
  canDelete: { type: Boolean, default: false },
  /** The page's header actions, as the desktop header shows them. */
  headerActions: { type: Array, default: () => [] },
  /** The page's header items with a `component` (splitHeaderItems). */
  headerComponents: { type: Array, default: () => [] },
  /** The page's primary header buttons (splitHeaderItems), at the row's end. */
  primaryActions: { type: Array, default: () => [] },
  /** The props a script's tab or panel section component gets. */
  getScriptProps: { type: Function, required: true },
  timeline: { type: Object, required: true },
  paginate: { type: Object, default: null },
  getTabActivities: { type: Function, required: true },
  connections: { type: Array, default: () => [] },
  attachmentsVersion: { type: Number, default: 0 },
  /** Reloads what the page shows besides the record itself. */
  onRefresh: { type: Function, required: true },
})

const { document } = useDocument(props.doctype, props.name)

const emit = defineEmits([
  'setImage',
  'attached',
  'duplicate',
  'openDesk',
  'resetLayout',
  'delete',
  'reload',
])

const activeTab = defineModel('activeTab', {
  type: String,
  default: 'activity',
})

const detailsOpen = ref(false)
const composer = ref(null)
const quickActionsBar = ref(null)

// Note and Task where their tab can add one (getRecordTabs)
const hasTabAction = (value) =>
  props.tabs.some((tab) => tab.value === value && tab.action)
const quickActions = computed(() =>
  addScriptQuickActions(
    getQuickActions({
      canEmail: props.canEmail,
      canNote: hasTabAction('notes'),
      canTask: hasTabAction('tasks'),
      canAttach: !props.lockReason,
    }),
    document.quickActions,
  ),
)

const isUnsaved = computed(() => Boolean(document.isDirty) && !props.lockReason)
const unsavedCount = computed(
  () =>
    Object.keys(
      getWritableChanges(props.meta, document.doc, document.originalDoc),
    ).length,
)

// an Email field in Details writes from the record's own composer
provide(
  'writeRecordEmail',
  props.canEmail ? (address) => composer.value.open('email', address) : null,
)

// `to` is an email's recipient, as when a contact's email is sent
function runQuickAction(key, to) {
  if (runScriptQuickAction(document.quickActions, key)) return
  if (openActivityForm(key, props.doctype, props.name)) return
  if (key === 'details') detailsOpen.value = true
  // the foot bar's Attach picks a file on the phone
  else if (key === 'attach') quickActionsBar.value?.attach()
  else composer.value.open(key, to)
}

// a script tab's action runs itself; a built-in one is a quick action's key
function runTabAction(action) {
  if (typeof action.run === 'function') action.run()
  else runQuickAction(action.key)
}

// the page's palette runs the phone's own actions
defineExpose({ quickActions, runQuickAction, runTabAction })

function save() {
  document.save.submit()
}

function discard() {
  document.doc = JSON.parse(JSON.stringify(document.originalDoc))
}

// unsaved edits are never replaced by a refresh
function refresh() {
  const reloads = [props.onRefresh()]
  if (!document.isDirty) reloads.push(document.reload())
  return Promise.allSettled(reloads)
}
</script>
