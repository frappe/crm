<template>
  <SettingsLayoutBase
    v-if="screen === 'list'"
    :title="__('Workflow Automations')"
    :description="__('Create workflow automations for CRM documents.')"
  >
    <template #title>
      <div class="flex items-center gap-2">
        <h2 class="flex h-5 whitespace-nowrap text-2xl-semibold leading-none">
          {{ __('Workflow Automations') }}
        </h2>
        <Tooltip :text="__('Explore Workflow Automations')">
          <button
            :aria-label="__('Explore Workflow Automations')"
            @click="openExplore('automations/introduction')"
          >
            <LucideCircleQuestionMark class="h-4 w-4 text-ink-gray-6" />
          </button>
        </Tooltip>
      </div>
    </template>
    <template #header-actions>
      <div class="flex items-center gap-2">
        <Button
          v-if="canAskFlow"
          :label="__('Create with Flow')"
          variant="subtle"
          icon-left="lucide-sparkles"
          @click="showFlowBuilder = true"
        />
        <Button
          :label="__('New')"
          variant="solid"
          icon-left="lucide-plus"
          @click="newAutomation"
        />
      </div>
    </template>
    <template v-if="showSearch" #header-bottom>
      <div class="relative">
        <TextInput
          v-model="search"
          :placeholder="__('Search')"
          :debounce="300"
          class="rounded-4 border-outline-gray-2 bg-surface-gray-2"
        >
          <template #prefix>
            <span class="lucide-search size-4" aria-hidden="true" />
          </template>
        </TextInput>
        <Button
          v-if="search"
          icon="lucide-x"
          variant="ghost"
          class="absolute right-1 top-1/2 -translate-y-1/2"
          @click="search = ''"
        />
      </div>
    </template>
    <template #content>
      <div v-if="automations.list.loading" class="mt-10 flex justify-center">
        <LoadingIndicator class="w-4" />
      </div>
      <EmptyState
        v-else-if="!filteredAutomations.length"
        name="Workflow Automations"
        :icon="WorkflowIcon"
        :title="__('No workflow automations yet')"
        :description="__('Add one to get started.')"
        width="lg"
      />
      <List
        v-else
        class="workflow-automation-list"
        :columns="listColumns"
        :row-height="56"
        divider="full"
      >
        <ListHeader class="sticky top-0 z-10 mx-3 bg-surface-elevation-2">
          <ListHeaderCell>{{ __('Name') }}</ListHeaderCell>
          <ListHeaderCell>{{ __('Document Type') }}</ListHeaderCell>
          <ListHeaderCell>{{ __('Enabled') }}</ListHeaderCell>
          <ListHeaderCell>{{ __('Created By') }}</ListHeaderCell>
        </ListHeader>
        <ListRows
          v-slot="{ item: row }"
          :items="filteredAutomations"
          row-key="name"
        >
          <ListRow :value="row.name" @click="openAutomation(row)">
            <ListCell>
              <span class="truncate text-base-medium text-ink-gray-7">
                {{ row.title || row.name }}
              </span>
            </ListCell>
            <ListCell>
              <span class="truncate text-sm">
                {{ row.document_type || __('Any document') }}
              </span>
            </ListCell>
            <ListCell>
              <div @click.stop>
                <Switch
                  size="sm"
                  :model-value="Boolean(row.enabled)"
                  :disabled="toggling.has(row.name)"
                  :aria-label="__('Enabled')"
                  @update:model-value="toggleAutomation(row, $event)"
                />
              </div>
            </ListCell>
            <ListCell>
              <div
                class="flex w-full items-center justify-between pr-1"
                @click.stop
              >
                <Tooltip :text="getUser(row.owner).full_name">
                  <UserAvatar :user="row.owner" size="sm" />
                </Tooltip>
                <Dropdown
                  align="end"
                  :options="rowOptions(row)"
                  @update:open="(open) => open && (confirmingDelete = '')"
                >
                  <Button
                    icon="lucide-more-horizontal"
                    variant="ghost"
                    class="ml-auto"
                  />
                </Dropdown>
              </div>
            </ListCell>
          </ListRow>
        </ListRows>
      </List>
    </template>
  </SettingsLayoutBase>
  <WorkflowAutomationDetail
    v-else
    :key="`${selectedAutomation}:${detailRevision}`"
    :automation-name="selectedAutomation"
    @edit="showBuilder = true"
    @edit-with-flow="showFlowBuilder = true"
    @back="backToList"
  />

<<<<<<< HEAD
  <!-- The builder overlays the settings dialog: wider, taller, and dismissable only
       through its own close button so a stray click can't drop unsaved steps. -->
  <Dialog v-model:open="showBuilder" size="6xl" bare :dismissible="false">
    <template #default>
      <div class="h-[calc(100vh_-_6rem)]">
        <WorkflowAutomationBuilder
          v-if="showBuilder"
          :automation-name="selectedAutomation"
          @update:dirty="dirty = $event"
          @close="requestClose"
          @saved="onSaved"
        />
      </div>
    </template>
  </Dialog>
=======
  <AutomationBuilderDialog
    v-model:open="showBuilder"
    :automation-name="selectedAutomation"
    doctype="CRM Lead"
    :parent-label="__('Workflow Automation')"
    :doctype-query="
      isAdmin() ? '' : 'crm.api.settings.ui.permitted_doctype_query'
    "
    :run-as-user="isAdmin() ? '' : getUser().name"
    @close="backToList"
    @saved="onSaved"
  />
  <WorkflowAutomationFlowDialog
    v-model="showFlowBuilder"
    :automation-name="screen === 'detail' ? selectedAutomation : ''"
    @saved="onFlowSaved"
  />
>>>>>>> 306d903 (feat: create with Flow from workflow automations)
</template>

<script setup>
import {
  canAskFlow,
  loadAskFlowAvailability,
} from '@/components/FlowChat/askFlow'
import SettingsLayoutBase from '@/components/Layouts/SettingsLayoutBase.vue'
import LucideCircleQuestionMark from '~icons/lucide/circle-question-mark'
import EmptyState from '@/components/ListViews/EmptyState.vue'
import WorkflowAutomationBuilder from './WorkflowAutomationBuilder.vue'
import WorkflowAutomationDetail from './WorkflowAutomationDetail.vue'
import WorkflowAutomationFlowDialog from './WorkflowAutomationFlowDialog.vue'
import UserAvatar from '@/components/UserAvatar.vue'
import WorkflowIcon from '~icons/lucide/workflow'
import { ConfirmDelete } from '@/utils'
import { createDialog } from '@/utils/dialogs'
import { usersStore } from '@/stores/users'
import { openExplore } from '@/data/explore'
import { disableSettingModalOutsideClick } from '@/composables/settings'
import {
  List,
  ListCell,
  ListHeader,
  ListHeaderCell,
  ListRow,
  ListRows,
} from 'frappe-ui/list'
import {
  Button,
  Dialog,
  Dropdown,
  LoadingIndicator,
  Switch,
  Tooltip,
  call,
  createListResource,
  toast,
} from 'frappe-ui'
import { computed, onUnmounted, reactive, ref, watch } from 'vue'

const { getUser } = usersStore()

const screen = ref('list')
const search = ref('')
const selectedAutomation = ref('')
const confirmingDelete = ref('')
const showBuilder = ref(false)
<<<<<<< HEAD
const dirty = ref(false)
=======
const showFlowBuilder = ref(false)
const detailRevision = ref(0)
>>>>>>> 306d903 (feat: create with Flow from workflow automations)
const toggling = reactive(new Set())

loadAskFlowAvailability()

const listColumns = [
  'minmax(0, 4fr)',
  'minmax(0, 2fr)',
  'minmax(0, 1fr)',
  'minmax(0, 1.5fr)',
]

// While the builder is up, a click outside must not take the settings dialog with it.
watch(showBuilder, (open) => (disableSettingModalOutsideClick.value = open))
onUnmounted(() => (disableSettingModalOutsideClick.value = false))

const automations = createListResource({
  doctype: 'Automation Flow',
  fields: [
    'name',
    'title',
    'document_type',
    'owner',
    'enabled',
    'creation',
    'modified',
  ],
  cache: ['workflowAutomations'],
  orderBy: 'creation desc',
  pageLength: 99,
  auto: true,
})

// On the template, not the div inside it: a declared slot still renders the layout's padded
// wrapper, which leaves a gap where the search box would have been.
const showSearch = computed(() => search.value || automations.data?.length > 9)

const filteredAutomations = computed(() => {
  const rows = automations.data || []
  const matches = search.value ? rows.filter((row) => matchesSearch(row)) : rows
  return sortByNewestCreated(matches)
})

function matchesSearch(row) {
  const query = search.value.toLowerCase()
  return [row.title, row.name, row.document_type, getUser(row.owner).full_name]
    .filter(Boolean)
    .some((value) => value.toLowerCase().includes(query))
}

function sortByNewestCreated(rows) {
  return [...rows].sort(compareCreatedDesc)
}

function compareCreatedDesc(a, b) {
  return compareDesc(a.creation, b.creation) || compareDesc(a.name, b.name)
}

function compareDesc(a, b) {
  return String(b || '').localeCompare(String(a || ''))
}

function newAutomation() {
  selectedAutomation.value = ''
  showBuilder.value = true
}

function openAutomation(automation) {
  selectedAutomation.value = automation.name
  screen.value = 'detail'
}

/** Closing the builder always lands back on the list, warning first about unsaved edits. */
function requestClose() {
  if (!dirty.value) return closeBuilder()
  createDialog({
    title: __('Unsaved changes'),
    message: __('You have unsaved changes. Do you wish to exit?'),
    size: 'sm',
    actions: [
      { label: __('Keep editing'), onClick: ({ close }) => close() },
      {
        label: __('Discard and exit'),
        variant: 'solid',
        theme: 'red',
        onClick: closeBuilder,
      },
    ],
  })
}

function closeBuilder({ close } = {}) {
  close?.()
  showBuilder.value = false
  dirty.value = false
  backToList()
}

function backToList() {
  selectedAutomation.value = ''
  screen.value = 'list'
  reloadList()
}

function onSaved(saved) {
  selectedAutomation.value = saved?.name || selectedAutomation.value
  reloadList()
}

function onFlowSaved(saved) {
  showFlowBuilder.value = false
  selectedAutomation.value = saved.name
  screen.value = 'detail'
  detailRevision.value += 1
  reloadList()
  toast.success(
    saved.created
      ? __('Automation created as a disabled draft')
      : __('Automation updated'),
  )
}

function reloadList() {
  automations.reload()
}

async function toggleAutomation(automation, enabled) {
  if (toggling.has(automation.name)) return
  const previous = automation.enabled
  automation.enabled = enabled ? 1 : 0
  toggling.add(automation.name)
  try {
    await updateEnabled(automation)
    toast.success(__('Automation updated'))
  } catch (error) {
    automation.enabled = previous
    toast.error(error?.message || __('Could not update automation'))
  } finally {
    toggling.delete(automation.name)
  }
}

function updateEnabled(automation) {
  return call('frappe.client.set_value', {
    doctype: 'Automation Flow',
    name: automation.name,
    fieldname: 'enabled',
    value: automation.enabled,
  })
}

function rowOptions(automation) {
  return [
    {
      label: __('Duplicate'),
      icon: 'lucide-copy',
      onClick: () => duplicateAutomation(automation),
    },
    ...ConfirmDelete({
      isConfirmingDelete: computed({
        get: () => confirmingDelete.value === automation.name,
        set: (value) => (confirmingDelete.value = value ? automation.name : ''),
      }),
      onConfirmDelete: () => deleteAutomation(automation),
    }),
  ]
}

async function duplicateAutomation(automation) {
  try {
    const source = await call('frappe.client.get', {
      doctype: 'Automation Flow',
      name: automation.name,
    })
    await call('frappe.client.insert', { doc: copyOf(source) })
    toast.success(__('Automation duplicated'))
    reloadList()
  } catch (error) {
    toast.error(error.messages?.[0] || __('Could not duplicate automation'))
  }
}

/** A copy starts disabled, so a half-reviewed flow never runs the moment it is saved. */
function copyOf(source) {
  return {
    ...withoutIdentity(source),
    doctype: 'Automation Flow',
    title: nextCopyTitle(source.title),
    enabled: 0,
    actions: (source.actions || []).map(withoutIdentity),
  }
}

const IDENTITY_FIELDS = [
  'name',
  'creation',
  'modified',
  'owner',
  'modified_by',
  'idx',
  'parent',
  'parentfield',
  'parenttype',
]

function withoutIdentity(row) {
  const copy = { ...row }
  IDENTITY_FIELDS.forEach((field) => delete copy[field])
  return copy
}

/** "Welcome lead sequence" -> "Welcome lead sequence (1)", skipping names already taken. */
function nextCopyTitle(title) {
  const taken = new Set((automations.data || []).map((row) => row.title))
  let index = 1
  while (taken.has(`${title} (${index})`)) index += 1
  return `${title} (${index})`
}

async function deleteAutomation(automation) {
  await call('frappe.client.delete', {
    doctype: 'Automation Flow',
    name: automation.name,
  })
  toast.success(__('Automation deleted'))
  confirmingDelete.value = ''
  reloadList()
}
</script>

<style scoped>
/* Match the header's rule so rows read as one table. */
.workflow-automation-list :deep([data-slot='list-divider']) {
  border-color: var(--outline-gray-2);
}
</style>
