<!-- The generic record page at phone width: back and status in the header, the record's tabs, and its quick actions at the foot. -->
<template>
  <LayoutHeader>
    <template #left-header>
      <RouterLink
        v-if="listRoute"
        :to="listRoute"
        class="flex min-w-0 items-center gap-0.5 rounded-4 py-1 pl-0.5 pr-1.5 text-base text-ink-gray-6 hover:bg-surface-gray-2"
      >
        <span class="lucide-chevron-left size-4 shrink-0" aria-hidden="true" />
        <span class="truncate">{{ __(doctype) }}</span>
      </RouterLink>
    </template>
    <template #right-header>
      <slot name="status" />
    </template>
  </LayoutHeader>
  <div class="flex min-h-0 flex-1 flex-col">
    <slot name="banner" />
    <PullToRefresh :onRefresh="refresh" class="min-h-0 flex-1">
      <RecordCardPhone
        :meta="meta"
        :doc="document.doc"
        :title="title"
        :name="name"
        :isReadOnly="Boolean(lockReason)"
        @setImage="(url) => emit('setImage', url)"
      />
      <RecordTabsPhone
        v-model:activeTab="activeTab"
        :doctype="doctype"
        :name="name"
        :tabs="tabs"
        :document="document"
        :timeline="timeline"
        :paginate="paginate"
        :getTabActivities="getTabActivities"
        :connections="connections"
        :attachmentsVersion="attachmentsVersion"
        :canCreate="lockReason !== 'read-only'"
        @created="onRefresh()"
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
      :doctype="doctype"
      :name="name"
      :title="title"
      :actions="quickActions"
      :canDuplicate="canDuplicate"
      :canDelete="canDelete"
      :scriptActionSources="scriptActionSources"
      @run="runQuickAction"
      @attached="emit('attached')"
      @duplicate="emit('duplicate')"
      @openDesk="emit('openDesk')"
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
    :canEmail="canEmail"
    @sent="timeline.reload()"
  />
</template>

<script setup>
import DiscardSaveBar from '@/components/DiscardSaveBar.vue'
import LayoutHeader from '@/components/LayoutHeader.vue'
import PullToRefresh from '@/components/PullToRefresh.vue'
import ComposerSheetPhone from '@/components/GenericRecord/phone/ComposerSheetPhone.vue'
import DetailsSheetPhone from '@/components/GenericRecord/phone/DetailsSheetPhone.vue'
import QuickActionsPhone from '@/components/GenericRecord/phone/QuickActionsPhone.vue'
import RecordCardPhone from '@/components/GenericRecord/phone/RecordCardPhone.vue'
import RecordTabsPhone from '@/components/GenericRecord/phone/RecordTabsPhone.vue'
import { useDoctypeModal } from '@/composables/doctypeModal'
import { getDoctypeRoute } from '@/utils/doctypeRoutes'
import { getWritableChanges } from '@/utils/recordPage'
import { getQuickActions } from '@/utils/recordPagePhone'
import { computed, provide, ref } from 'vue'

const props = defineProps({
  doctype: { type: String, required: true },
  name: { type: String, required: true },
  meta: { type: Object, required: true },
  /** The record's useDocument resource. */
  document: { type: Object, required: true },
  title: { type: String, required: true },
  tabs: { type: Array, required: true },
  panelSections: { type: Array, default: () => [] },
  lockReason: { type: String, default: null },
  canEmail: { type: Boolean, default: false },
  canDuplicate: { type: Boolean, default: false },
  canDelete: { type: Boolean, default: false },
  /** `[{ source, actions }]`: each form script's header actions. */
  scriptActionSources: { type: Array, default: () => [] },
  timeline: { type: Object, required: true },
  paginate: { type: Object, default: null },
  getTabActivities: { type: Function, required: true },
  connections: { type: Array, default: () => [] },
  attachmentsVersion: { type: Number, default: 0 },
  /** Reloads what the page shows besides the record itself. */
  onRefresh: { type: Function, required: true },
})

const emit = defineEmits([
  'setImage',
  'attached',
  'duplicate',
  'openDesk',
  'delete',
])

const activeTab = defineModel('activeTab', {
  type: String,
  default: 'activity',
})

const listRoute = computed(() => getDoctypeRoute(props.doctype))
const detailsOpen = ref(false)
const { showModal } = useDoctypeModal()
const composer = ref(null)

// Notes and Tasks are on where the doctype's timeline shows them
const hasTab = (value) => props.tabs.some((tab) => tab.value === value)
const quickActions = computed(() =>
  getQuickActions({
    canEmail: props.canEmail,
    canNote: hasTab('notes'),
    canTask: hasTab('tasks'),
    canAttach: !props.lockReason,
  }),
)

const isUnsaved = computed(
  () => Boolean(props.document.isDirty) && !props.lockReason,
)
const unsavedCount = computed(
  () =>
    Object.keys(
      getWritableChanges(
        props.meta,
        props.document.doc,
        props.document.originalDoc,
      ),
    ).length,
)

// an Email field in Details writes from the record's own composer
provide(
  'writeRecordEmail',
  props.canEmail ? (address) => composer.value.open('email', address) : null,
)

function runQuickAction(key) {
  if (key === 'details') detailsOpen.value = true
  else if (key === 'note') openActivityForm('FCRM Note', 'Note')
  else if (key === 'task') openActivityForm('CRM Task', 'Task')
  else composer.value.open(key)
}

// CRM's own Note and Task forms, linked to this record
function openActivityForm(doctype, title) {
  showModal({
    doctype,
    title,
    defaults: {
      reference_doctype: props.doctype,
      reference_docname: props.name,
    },
    callbacks: { afterInsert: () => props.timeline.reload() },
  })
}

function save() {
  props.document.save.submit()
}

function discard() {
  props.document.doc = JSON.parse(JSON.stringify(props.document.originalDoc))
}

// unsaved edits are never replaced by a refresh
function refresh() {
  const reloads = [props.onRefresh()]
  if (!props.document.isDirty) reloads.push(props.document.reload())
  return Promise.allSettled(reloads)
}
</script>
