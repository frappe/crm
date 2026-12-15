<!-- The DocType page: what CRM draws for a record of doctype "DocType" (crm_pages/doctypes/doctype/views.json), for every doctype. Two bars: the header (DocType / <doctype> / <part> ▾, the standing badge, Not saved, ⋯, Save) and the tab strip, Layout | Settings. Layout is the Customize editor inline, on the part the last crumb picks; every part's changes wait in one draft and one Save stores them. Switching part or tab asks nothing; leaving the page with changes asks to discard them. System Manager only, on a computer. -->
<template>
  <LayoutHeader>
    <template #left-header>
      <ViewBreadcrumbs
        :label="__('DocType')"
        :route="getDoctypeRoute('DocType')"
      >
        <router-link
          v-if="hasPartMenu"
          :to="{
            path: route.path,
            query: route.query,
            hash: getLayoutHash(firstPartKey),
          }"
          class="min-w-0 truncate rounded px-1 py-1 text-lg-medium text-ink-gray-5 hover:text-ink-gray-7 focus:outline-none focus-visible:ring-2 focus-visible:ring-outline-gray-3"
        >
          {{ doctypeLabel }}
        </router-link>
        <span
          v-else
          class="min-w-0 truncate px-1 py-1 text-lg-medium text-ink-gray-9"
        >
          {{ doctypeLabel }}
        </span>
        <template v-if="hasPartMenu">
          <span class="mx-0.5 text-base text-ink-gray-4" aria-hidden="true">
            /
          </span>
          <Dropdown :options="partOptions">
            <template #default="{ open }">
              <Button
                variant="ghost"
                class="shrink-0 !px-1 text-lg-medium text-nowrap"
                :label="partTitle"
                :iconRight="open ? 'lucide-chevron-up' : 'lucide-chevron-down'"
              />
            </template>
          </Dropdown>
        </template>
      </ViewBreadcrumbs>
      <template v-if="state === 'loaded'">
        <Tooltip :text="standing.help">
          <Badge :label="standing.label" theme="gray" variant="subtle" />
        </Tooltip>
        <span
          v-if="page.standing === 'core'"
          class="min-w-0 truncate text-base text-ink-gray-5"
        >
          {{ __('Layouts can change here. Fields and settings cannot.') }}
        </span>
        <Badge
          v-if="draft.isDirty.value"
          :label="__('Not saved')"
          theme="amber"
          variant="subtle"
        />
      </template>
      <Skeleton
        v-else-if="state === 'loading' && !isNarrow"
        class="h-5 w-16 rounded"
      />
    </template>
    <template v-if="isEditable" #right-header>
      <Dropdown align="end" :options="moreMenu">
        <Button
          variant="ghost"
          icon="lucide-ellipsis"
          :aria-label="__('More')"
        />
      </Dropdown>
      <Button
        variant="solid"
        :label="__('Save')"
        :disabled="!draft.isDirty.value"
        :loading="saving"
        @click="save"
      />
    </template>
  </LayoutHeader>
  <ErrorPage
    v-if="state === 'not-permitted'"
    :errorTitle="__('Not permitted')"
    :errorMessage="__('Only a System Manager can edit {0}', [name])"
  />
  <ErrorPage
    v-else-if="state === 'not-found'"
    :errorTitle="__('Document not found')"
    :errorMessage="__('{0} {1} does not exist', [__('DocType'), name])"
  />
  <ErrorPage
    v-else-if="state === 'error'"
    :errorTitle="__('Error occurred')"
    :errorMessage="pageResource.error?.messages?.[0] || __('An error occurred')"
  />
  <EmptyState
    v-else-if="isNarrow"
    icon="lucide-monitor"
    :title="__('Edit on a computer')"
    :description="
      __(
        'The DocType page needs a wider window. Open this link on a computer to change {0}.',
        [doctypeLabel],
      )
    "
    :actions="listAction ? [listAction] : []"
  />
  <Tabs
    v-else
    :modelValue="address.tab"
    as="div"
    class="flex min-h-0 flex-1 flex-col overflow-hidden [&>[role='tabpanel']:not([hidden])]:flex [&>[role='tabpanel']:not([hidden])]:grow [&>[data-slot=tab-panel]]:min-h-0 [&>[data-slot=tab-panel]]:flex-col"
    @update:modelValue="openTab"
  >
    <RecordTabBar :tabs="TABS" :activeTab="address.tab" />
    <TabPanel value="layout">
      <div ref="layoutRoot" class="flex min-h-0 flex-1 flex-col">
        <CustomizeEditor
          v-if="editor"
          :doctype="name"
          :part="part"
          :editor="editor"
          :isLoading="isLayoutLoading"
        />
        <EmptyState
          v-else
          inline
          icon="lucide-layout-list"
          :title="__('No layouts')"
          :description="
            __(
              '{0} has no record page in CRM, so it has no layouts to change.',
              [doctypeLabel],
            )
          "
        />
      </div>
    </TabPanel>
    <TabPanel value="settings">
      <DoctypeSettings
        :doctype="name"
        :page="page"
        :section="address.section || ''"
        @update:section="openSection"
      />
    </TabPanel>
  </Tabs>
</template>

<script setup>
import CustomizeEditor from '@/components/CustomizeDialog/CustomizeEditor.vue'
import ErrorPage from '@/components/ErrorPage.vue'
import { useLayoutSaved } from '@/components/CustomizeDialog/customizeDialog'
import { useEditorKeys } from '@/components/CustomizeDialog/editorKeys'
import { CUSTOMIZE_RECORD } from '@/components/CustomizeDialog/keys'
import { getLayoutParts } from '@/components/CustomizeDialog/layoutStore'
import {
  findPart,
  getPartGroups,
  rowPart,
  rowPartKey,
} from '@/components/CustomizeDialog/parts'
import RecordTabBar from '@/components/GenericRecord/RecordTabBar.vue'
import LayoutHeader from '@/components/LayoutHeader.vue'
import EmptyState from '@/components/ListViews/EmptyState.vue'
import ViewBreadcrumbs from '@/components/ViewBreadcrumbs.vue'
import { useTabTitle } from '@/composables/tabTitle'
import { useShortcut } from '@/composables/useKeyboardShortcuts'
import { isDialogRecord } from '@/pageFiles/views'
import {
  getDoctypeNoun,
  getDoctypeRoute,
  getDoctypeSlug,
} from '@/utils/doctypeRoutes'
import { SHORTCUTS, getTabIndex } from '@/utils/shortcuts'
import { useEventListener, useMediaQuery } from '@vueuse/core'
import {
  Badge,
  Button,
  Dropdown,
  Skeleton,
  TabPanel,
  Tabs,
  Tooltip,
  dialog,
  toast,
} from 'frappe-ui'
import { computed, provide, ref, shallowRef, watch } from 'vue'
import {
  onBeforeRouteLeave,
  onBeforeRouteUpdate,
  useRoute,
  useRouter,
} from 'vue-router'
import {
  createDoctypePageResource,
  getStanding,
  hasLayouts,
} from './doctypePageData'
import {
  getLayoutHash,
  getSettingsHash,
  parseDoctypePageHash,
} from './doctypePageHash'
import { useLayoutDraft } from './layoutDraft'

const props = defineProps({
  /** "DocType": the page replaces its record page. */
  doctype: { type: String, required: true },
  /** The doctype this page edits. */
  name: { type: String, required: true },
  query: { type: Object, default: () => ({}) },
})

const TABS = [
  { value: 'layout', label: 'Layout', iconLeft: 'lucide-layout-list' },
  { value: 'settings', label: 'Settings', iconLeft: 'lucide-settings' },
]

const route = useRoute()
const router = useRouter()
const isNarrow = useMediaQuery('(max-width: 1023.98px)')
const doctypeLabel = __(props.name)
useTabTitle(() => __('{0} · DocType', [doctypeLabel]))

const pageResource = createDoctypePageResource(props.name)
const page = computed(() => pageResource.data || null)
const state = computed(() => {
  const errorType = pageResource.error?.exc_type
  if (errorType === 'PermissionError') return 'not-permitted'
  if (errorType === 'DoesNotExistError') return 'not-found'
  if (pageResource.error) return 'error'
  return page.value ? 'loaded' : 'loading'
})
const standing = computed(() => getStanding(page.value))
// a table row or a single has no record page in CRM, so no layouts; until the
// page is in, the doctypes with a CRM address (the boot's slugs) load their editor beside it
const hasLayout = computed(() =>
  page.value ? hasLayouts(page.value) : Boolean(getDoctypeSlug(props.name)),
)
const isEditable = computed(
  () => !isNarrow.value && ['loaded', 'loading'].includes(state.value),
)
const hasPartMenu = computed(() => isEditable.value && hasLayout.value)

const address = computed(() => parseDoctypePageHash(route.hash))

// parts, as the Customize dialog lists them, in one list and Table rows
const opensInDialog = isDialogRecord(props.name)
const firstPartKey = opensInDialog ? 'Quick Entry' : 'Details'
// the tables, for Table rows; none asked for a doctype with no layouts
const layoutParts = computed(() =>
  hasLayout.value ? getLayoutParts(props.name) : null,
)
// the Settings tab's crumb names the part Layout shows
const lastPartKey = ref(address.value.part || firstPartKey)
watch(
  () => address.value.part,
  (key) => key && (lastPartKey.value = key),
)
const groups = computed(() =>
  getPartGroups({
    doctype: props.name,
    isDialogRecord: opensInDialog,
    tables: layoutParts.value?.data?.tables,
    currentKey: lastPartKey.value,
  }),
)
const part = computed(
  () =>
    findPart(groups.value, lastPartKey.value) ||
    getUnlistedPart(lastPartKey.value),
)

// a table's rows read "<Table> rows" in the crumb
const partTitle = computed(() =>
  part.value.type === 'Grid Row'
    ? __('{0} rows', [part.value.label])
    : part.value.title,
)

// a row part named by the address before the tables are in; any other unknown part is the first
function getUnlistedPart(key) {
  const child =
    key.startsWith(rowPartKey('')) && key.slice(rowPartKey('').length)
  if (child && !layoutParts.value?.data)
    return rowPart(props.name, { doctype: child, label: child, fieldname: '' })
  return findPart(groups.value, firstPartKey)
}

const draft = useLayoutDraft()
// the editor draws fields empty: the page has no record
provide(CUSTOMIZE_RECORD, { doc: null, titles: null })
const editor = shallowRef(null)
watch(
  () => hasLayout.value && part.value.key,
  (key) => (editor.value = key ? draft.getEditor(part.value) : null),
  { immediate: true },
)
// a row part draws with its shared-layout line, so nothing moves in after it
const isLayoutLoading = computed(
  () =>
    !editor.value?.loaded.value ||
    (part.value.type === 'Grid Row' && !layoutParts.value?.data),
)

const partOptions = computed(() => {
  const option = (item) => ({
    label: item.label,
    icon: item.icon,
    selected: item.key === part.value.key,
    onClick: () => openPart(item.key),
  })
  const tables = groups.value.find((group) => group.group === __('Table rows'))
  const own = groups.value.filter((group) => group !== tables)
  return [
    {
      group: 'parts',
      hideLabel: true,
      options: own.flatMap((group) => group.parts).map(option),
    },
    tables && { group: tables.group, options: tables.parts.map(option) },
    {
      group: 'reset',
      hideLabel: true,
      options: [
        {
          label: __('Reset {0} to default', [partTitle.value]),
          icon: 'lucide-rotate-ccw',
          onClick: resetPart,
        },
      ],
    },
  ].filter(Boolean)
})

const listAction = computed(() =>
  hasLayout.value
    ? {
        label: __('Open {0} list', [getDoctypeNoun(props.name)]),
        icon: 'lucide-list',
        onClick: () => router.push(getDoctypeRoute(props.name)),
      }
    : null,
)
const moreMenu = computed(() =>
  [
    listAction.value,
    {
      label: __('Discard changes'),
      icon: 'lucide-undo-2',
      disabled: !draft.isDirty.value,
      onClick: discard,
    },
  ].filter(Boolean),
)

function openTab(tab) {
  const hash =
    tab === 'settings'
      ? getSettingsHash(address.value.section || 'naming')
      : getLayoutHash(part.value.key)
  router.replace({ path: route.path, query: route.query, hash })
}

function openPart(key) {
  router.replace({
    path: route.path,
    query: route.query,
    hash: getLayoutHash(key),
  })
}

function openSection(section) {
  router.replace({
    path: route.path,
    query: route.query,
    hash: getSettingsHash(section),
  })
}

function resetPart() {
  openPart(part.value.key)
  editor.value?.reset()
}

function discard() {
  draft.discard()
  editor.value = hasLayout.value ? draft.getEditor(part.value) : null
}

const saving = ref(false)
const layoutSaved = useLayoutSaved()

async function save() {
  if (showUnfinished()) return
  saving.value = true
  try {
    const { saved, failed } = await draft.save()
    for (const each of saved)
      layoutSaved.emit({ doctype: props.name, part: each })
    if (failed) return showRefusal(failed, saved)
    toast.success(__('Saved'))
  } finally {
    saving.value = false
  }
}

// Save stops at the first field missing its type's setting; its part opens and its panel says why
function showUnfinished() {
  for (const each of draft.changed.value) each.stoppedAt.value = null
  const unfinished = draft.changed.value.find(
    (each) => each.unfinishedField.value,
  )
  if (!unfinished) return false
  const field = unfinished.unfinishedField.value
  unfinished.stoppedAt.value = field.fieldname
  openPart(unfinished.part.key)
  unfinished.select.field(field.fieldname)
  return true
}

// the part the server refused opens; the parts saved before it stay saved
function showRefusal({ editor: refused, error }, saved) {
  openPart(refused.part.key)
  const reason =
    error?.messages?.[0] || __('Could not save {0}', [refused.part.title])
  toast.error(
    saved.length
      ? __('Saved {0}. {1}', [
          saved.map((each) => each.title).join(', '),
          reason,
        ])
      : reason,
  )
}

function confirmLeave() {
  if (!draft.isDirty.value) return true
  return new Promise((resolve) =>
    dialog.confirm({
      title: __('Discard changes?'),
      message: __('{0} has changes that are not saved.', [doctypeLabel]),
      confirmLabel: __('Discard'),
      cancelLabel: __('Keep editing'),
      theme: 'red',
      onConfirm: () => resolve(true),
      onCancel: () => resolve(false),
    }),
  )
}
onBeforeRouteLeave(confirmLeave)
// a tab, a part or a section is the same page: only another doctype leaves it
onBeforeRouteUpdate((to, from) => to.path === from.path || confirmLeave())
useEventListener(window, 'beforeunload', (event) => {
  if (!draft.isDirty.value) return
  event.preventDefault()
  event.returnValue = ''
})

// the editor's keys: Esc clears the selection, Alt+Arrow moves it
const layoutRoot = ref(null)
useEditorKeys(
  layoutRoot,
  () => editor.value,
  () => editor.value?.select.none(),
)
useShortcut({
  shortcut: SHORTCUTS.save,
  enabled: () => isEditable.value && draft.isDirty.value && !saving.value,
  action: save,
})
useShortcut({
  match: (event) => getTabIndex(event) >= 0,
  enabled: (event) => isEditable.value && Boolean(TABS[getTabIndex(event)]),
  action: (event) => openTab(TABS[getTabIndex(event)].value),
})
</script>
