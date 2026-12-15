<!-- The DocType page in one mode (DoctypePage.vue picks it). Two bars: the header (DocType / <doctype> / <part> ▾, the Design | Customize switch when both modes apply, the standing badge, Not saved, the finder, undo and redo, ⋯, Save) and the tab strip, Layout | Settings. Design changes the DocType itself (the app's files, in developer mode) and leaves out what this site added; Customize saves this site's changes. Layout is the Customize editor inline, on the part the last crumb picks; Settings edits the doctype's settings. Every part's and setting's changes wait in one draft with one undo stack, and one Save stores them. Switching part or tab asks nothing; switching mode with changes asks Cancel, Discard or Save first; leaving the page with changes asks to discard them. System Manager only, on a computer. -->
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
        <TabButtons
          v-if="modeOptions && !isNarrow"
          :options="modeOptions"
          :modelValue="mode"
          class="shrink-0"
          @update:modelValue="switchMode"
        />
        <Tooltip :text="standing.help">
          <Badge
            :label="standing.label"
            theme="gray"
            variant="subtle"
            class="shrink-0"
          />
        </Tooltip>
        <span
          v-if="standingLine"
          class="min-w-0 truncate text-base text-ink-gray-5"
        >
          {{ standingLine }}
        </span>
        <Badge
          v-if="pageDraft.isDirty.value"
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
      <DoctypeFinder
        :sources="finderSources"
        :enabled="isEditable && state === 'loaded'"
        @pickField="openField"
        @pickSetting="openSetting"
      />
      <div class="flex items-center">
        <ShortcutTooltip :label="__('Undo')" combo="Mod+Z">
          <Button
            variant="ghost"
            icon="lucide-undo"
            :aria-label="__('Undo')"
            :disabled="!history.canUndo.value"
            @click="history.undo"
          />
        </ShortcutTooltip>
        <ShortcutTooltip :label="__('Redo')" combo="Mod+Shift+Z">
          <Button
            variant="ghost"
            icon="lucide-redo"
            :aria-label="__('Redo')"
            :disabled="!history.canRedo.value"
            @click="history.redo"
          />
        </ShortcutTooltip>
      </div>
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
        :disabled="!pageDraft.isDirty.value"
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
        >
          <template #canvas-top>
            <div
              v-if="isSiteLayoutShown"
              class="mx-auto max-w-[58rem] px-10 pt-5"
              @click.stop
            >
              <Alert
                :title="__('This site draws its own {0} layout', [part.title])"
                :description="
                  __(
                    'Its records show that layout, not the one {0} ships and you change here.',
                    [page.app_title],
                  )
                "
                :primaryAction="customizeAction"
                dismissible
                @dismiss="dismissedNotices.add(part.key)"
              />
            </div>
          </template>
          <template #panel-top>
            <div
              v-if="isDesign && page?.site_custom_fields"
              class="flex h-[42px] shrink-0 items-center gap-1"
            >
              <Tooltip
                :text="
                  __(
                    'Design shows {0} as {1} ships it. Fields and changes this site added are in Customize.',
                    [doctypeLabel, page.app_title],
                  )
                "
              >
                <span class="truncate text-base text-ink-gray-6">
                  {{ siteFieldsLabel }}
                </span>
              </Tooltip>
              <span class="flex-1" />
              <Button
                v-if="customizeAction"
                variant="ghost"
                iconRight="lucide-arrow-right"
                class="-mr-2"
                :label="__('Edit in Customize')"
                @click="switchMode('Customize')"
              />
            </div>
          </template>
        </CustomizeEditor>
        <div v-else-if="hasLayout" class="flex min-h-0 flex-1">
          <div class="min-w-0 flex-1 overflow-hidden">
            <CustomizeSkeleton :part="part" />
          </div>
          <div class="w-[23rem] shrink-0 border-l border-outline-gray-1" />
        </div>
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
        :draft="pageDraft.settings"
        :focus="focusedSetting"
        @design="switchMode('Design')"
      />
    </TabPanel>
  </Tabs>
  <ExportDialog
    v-if="canExport"
    v-model:open="isExporting"
    :page="page"
    @exported="afterExport"
  />
</template>

<script setup>
import CustomizeEditor from '@/components/CustomizeDialog/CustomizeEditor.vue'
import CustomizeSkeleton from '@/components/CustomizeDialog/CustomizeSkeleton.vue'
import ErrorPage from '@/components/ErrorPage.vue'
import ShortcutTooltip from '@/components/ShortcutTooltip.vue'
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
import { afterMenuCloses } from '@/components/GenericRecord/customize/menuFocus'
import { useShortcut } from '@/composables/useKeyboardShortcuts'
import { isDialogRecord } from '@/pageFiles/views'
import {
  getDoctypeNoun,
  getDoctypeRoute,
  getDoctypeSlug,
} from '@/utils/doctypeRoutes'
import { getMeta } from '@/stores/meta'
import { SHORTCUTS, getTabIndex } from '@/utils/shortcuts'
import { useEventListener, useMediaQuery } from '@vueuse/core'
import {
  Alert,
  Badge,
  Button,
  Dropdown,
  Skeleton,
  TabButtons,
  TabPanel,
  Tabs,
  Tooltip,
  dialog,
  toast,
} from 'frappe-ui'
import {
  computed,
  nextTick,
  provide,
  reactive,
  ref,
  shallowRef,
  watch,
} from 'vue'
import {
  onBeforeRouteLeave,
  onBeforeRouteUpdate,
  useRoute,
  useRouter,
} from 'vue-router'
import {
  createDoctypePageResource,
  getStanding,
  getStandingLine,
  hasLayouts,
} from './doctypePageData'
import {
  askModeSwitch,
  getDefaultMode,
  getModeOptions,
  getModeQuery,
  getSavedMessage,
  parseModeQuery,
  withoutMode,
} from './doctypeModes'
import {
  getLayoutHash,
  getSettingsHash,
  parseDoctypePageHash,
} from './doctypePageHash'
import { FIND_FIELD_HASH } from '@/utils/layerHash'
import DoctypeFinder from './DoctypeFinder.vue'
import DoctypeSettings from './DoctypeSettings.vue'
import ExportDialog from './ExportDialog.vue'
import { findFieldPart } from './finderItems'
import { usePageDraft } from './pageDraft'
import { getPartOptions } from './partMenu'
import { getRefusedRowKey } from './settingsCatalogue'

const props = defineProps({
  /** "DocType": the page replaces its record page. */
  doctype: { type: String, required: true },
  /** The doctype this page edits. */
  name: { type: String, required: true },
  query: { type: Object, default: () => ({}) },
  /** The mode the URL asks for, 'Design' or 'Customize'; null for the page's own. */
  mode: { type: String, default: null },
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

const pageResource = createDoctypePageResource(props.name, props.mode)
const page = computed(() => pageResource.data || null)
/** The mode in view: the one asked for, else the one the page opens in, once it is in. */
const mode = computed(() => props.mode || page.value?.mode || null)
const isDesign = computed(() => mode.value === 'Design')
const modeOptions = computed(() => page.value && getModeOptions(page.value))
const standingLine = computed(() => getStandingLine(page.value))
const state = computed(() => {
  const errorType = pageResource.error?.exc_type
  if (errorType === 'PermissionError') return 'not-permitted'
  if (errorType === 'DoesNotExistError') return 'not-found'
  if (pageResource.error) return 'error'
  return page.value ? 'loaded' : 'loading'
})
const standing = computed(() => getStanding(page.value))
// a mode this user cannot open (developer mode is off): the page's own mode
watch(
  () => pageResource.error?.exc_type,
  (type) => {
    if (type !== 'PermissionError' || !props.mode) return
    const query = withoutMode(route.query)
    router.replace({ path: route.path, query, hash: route.hash })
  },
  { immediate: true },
)
// a table row or a single has no record page in CRM, so no layouts; until the
// page is in, the doctypes with a CRM address (the boot's slugs) load their editor beside it
const hasLayout = computed(() =>
  page.value ? hasLayouts(page.value) : Boolean(getDoctypeSlug(props.name)),
)
const isEditable = computed(
  () => !isNarrow.value && ['loaded', 'loading'].includes(state.value),
)
const hasPartMenu = computed(() => isEditable.value && hasLayout.value)

// the field finder holds the hash while open; the page stays on its tab and part
const pageHash = ref(route.hash === FIND_FIELD_HASH ? '' : route.hash)
watch(
  () => route.hash,
  (hash) => hash !== FIND_FIELD_HASH && (pageHash.value = hash),
)
const address = computed(() => parseDoctypePageHash(pageHash.value))

// parts, as the Customize dialog lists them, in one list and Table rows
const opensInDialog = isDialogRecord(props.name)
const firstPartKey = opensInDialog ? 'Quick Entry' : 'Details'
// the tables, for Table rows; none asked for a doctype with no layouts
const layoutParts = computed(() =>
  hasLayout.value && mode.value
    ? getLayoutParts(props.name, isDesign.value ? 'Design' : null)
    : null,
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

const pageDraft = usePageDraft(props.name, pageResource, mode)
const { layouts: draft, history } = pageDraft
// the editor draws fields empty: the page has no record
provide(CUSTOMIZE_RECORD, { doc: null, titles: null })
const editor = shallowRef(null)
// the editor waits for the mode: Design reads the DocType itself
watch(
  () => hasLayout.value && mode.value && part.value.key,
  (key) => (editor.value = key ? draft.getEditor(part.value) : null),
  { immediate: true },
)
// a row part draws with its shared-layout line, so nothing moves in after it
const isLayoutLoading = computed(
  () =>
    !editor.value?.loaded.value ||
    (part.value.type === 'Grid Row' && !layoutParts.value?.data),
)

const partOptions = computed(() =>
  getPartOptions({
    groups: groups.value,
    currentKey: part.value.key,
    partTitle: partTitle.value,
    standing: page.value?.standing,
    isDesign: isDesign.value,
    layoutParts: layoutParts.value?.data,
    openPart,
    resetPart,
  }),
)

const listAction = computed(() =>
  hasLayout.value
    ? {
        label: __('Open {0} list', [getDoctypeNoun(props.name)]),
        icon: 'lucide-list',
        onClick: () => router.push(getDoctypeRoute(props.name)),
      }
    : null,
)
// Export customizations: Customize on a standard doctype, in developer mode (get_doctype_page's `export`)
const canExport = computed(
  () =>
    mode.value === 'Customize' &&
    page.value?.standing === 'standard' &&
    Boolean(page.value?.export),
)
const isExporting = ref(false)
const moreMenu = computed(() =>
  [
    {
      group: 'page',
      hideLabel: true,
      options: [
        listAction.value,
        {
          label: __('Discard changes'),
          icon: 'lucide-undo-2',
          disabled: !pageDraft.isDirty.value,
          onClick: discard,
        },
      ].filter(Boolean),
    },
    canExport.value && {
      group: 'export',
      hideLabel: true,
      options: [
        {
          label: __('Export customizations to {0}…', [page.value.app_title]),
          icon: 'lucide-package',
          onClick: () => afterMenuCloses(() => (isExporting.value = true)),
        },
      ],
    },
  ].filter(Boolean),
)

// the export wrote the site's layouts into the app: what this page shows of them changed
function afterExport() {
  pageResource.reload()
  layoutParts.value?.reload()
  for (const each of draft.opened.value)
    if (!each.isDirty.value) each.resource.reload()
}

// "N site custom fields · Edit in Customize": what Design leaves out
const siteFieldsLabel = computed(() =>
  page.value?.site_custom_fields === 1
    ? __('1 site custom field')
    : __('{0} site custom fields', [page.value?.site_custom_fields]),
)
const customizeAction = computed(() =>
  page.value?.modes?.some((each) => each.mode === 'Customize' && !each.refusal)
    ? {
        label: __('Open in Customize'),
        onClick: () => switchMode('Customize'),
      }
    : null,
)
// Design, a part this site keeps its own layout of: a notice over the canvas, until dismissed
const dismissedNotices = reactive(new Set())
const isSiteLayoutShown = computed(
  () =>
    isDesign.value &&
    Boolean(page.value) &&
    Boolean(editor.value?.loaded.value?.site_layout) &&
    !dismissedNotices.has(part.value.key),
)

/** Opens the page in `next` mode; the address change asks first when this mode has changes. */
function switchMode(next) {
  if (next === mode.value || !page.value) return
  router.push({
    path: route.path,
    query: getModeQuery(page.value, route.query, next),
    hash: route.hash,
  })
}

function openTab(tab) {
  const hash =
    tab === 'settings' ? getSettingsHash() : getLayoutHash(part.value.key)
  router.replace({ path: route.path, query: route.query, hash })
}

function openPart(key) {
  router.replace({
    path: route.path,
    query: route.query,
    hash: getLayoutHash(key),
  })
}

function resetPart() {
  openPart(part.value.key)
  editor.value?.reset()
}

function discard() {
  pageDraft.discard()
  editor.value = hasLayout.value ? draft.getEditor(part.value) : null
}

// the finder searches the doctype's fields, each table row part's, and the settings
const { doctypeMeta } = getMeta(props.name)
const finderSources = computed(() => {
  const rows = groups.value.flatMap((group) =>
    group.parts.filter((each) => each.type === 'Grid Row'),
  )
  return {
    kind: page.value?.kind,
    design: isDesign.value,
    keys: page.value ? Object.keys(page.value.settings) : null,
    doctypes: [
      hasLayout.value && { meta: doctypeMeta.value },
      ...rows.map((row) => ({
        meta: getMeta(row.doctype).doctypeMeta.value,
        partKey: row.key,
        place: __('{0} rows', [row.label]),
      })),
    ].filter(Boolean),
  }
})

/** Opens the part that places a found field, and selects it once the part is in. */
function openField({ fieldname, partKey }) {
  const own = part.value.type === 'Grid Row' ? firstPartKey : part.value.key
  const key =
    partKey || findFieldPart(fieldname, draft.opened.value, part.value.key, own)
  openPart(key)
  const found = draft.getEditor(findPart(groups.value, key) || part.value)
  whenLoaded(found, async () => {
    found.select.field(fieldname)
    await nextTick()
    layoutRoot.value
      ?.querySelector(`[data-field][data-fieldname="${CSS.escape(fieldname)}"]`)
      ?.scrollIntoView({ block: 'center' })
  })
}

function whenLoaded(each, then) {
  if (each.loaded.value) return then()
  const stop = watch(each.loaded, (loaded) => {
    if (!loaded) return
    stop()
    then()
  })
}

// a setting opens the Settings tab, scrolled to its row
const focusedSetting = ref(null)
function openSetting({ key }) {
  openTab('settings')
  focusedSetting.value = { key }
}

const saving = ref(false)
const layoutSaved = useLayoutSaved()

async function save() {
  if (showUnfinished()) return
  saving.value = true
  const changedParts = draft.changed.value.map((each) => each.part)
  try {
    const { saved, failed, written } = await pageDraft.save()
    for (const each of getSavedParts(changedParts, failed))
      layoutSaved.emit({ doctype: props.name, part: each })
    layoutParts.value?.reload()
    if (failed?.settings) return showSettingsRefusal()
    if (failed) return showRefusal(failed, saved)
    toast.success(getSavedMessage(written))
    return true
  } finally {
    saving.value = false
  }
}

// the parts a save stored: none after a settings refusal, those before a refused part
function getSavedParts(parts, failed) {
  if (failed?.settings) return []
  if (!failed) return parts
  return parts.slice(0, parts.indexOf(failed.editor.part))
}

// the Settings tab opens at the refused row; Frappe's reason is under it
function showSettingsRefusal() {
  openSetting({ key: getRefusedRowKey(pageDraft.settings.refusal.value) })
  toast.error(__('Not saved'))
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
    saved.length ? __('Saved {0}. {1}', [saved.join(', '), reason]) : reason,
  )
}

function confirmLeave() {
  if (!pageDraft.isDirty.value) return true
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
// a tab, a part or a section is the same page: only another doctype leaves
// it; another mode asks to save or discard this mode's changes first
onBeforeRouteUpdate((to, from) => {
  if (to.path !== from.path) return confirmLeave()
  const next = parseModeQuery(to.query) || getDefaultMode(page.value)
  if (parseModeQuery(to.query) === props.mode || !pageDraft.isDirty.value)
    return true
  return askModeSwitch({
    label: doctypeLabel,
    from: mode.value,
    to: next,
    save: async () => Boolean(await save()),
    discard,
  })
})
useEventListener(window, 'beforeunload', (event) => {
  if (!pageDraft.isDirty.value) return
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
  enabled: () => isEditable.value && pageDraft.isDirty.value && !saving.value,
  action: save,
})
// Ctrl+Z and Ctrl+Shift+Z; in a field they stay the field's own
const isUndoKey = (event, shift) =>
  (event.metaKey || event.ctrlKey) &&
  !event.altKey &&
  Boolean(event.shiftKey) === shift &&
  event.key.toLowerCase() === 'z'
useShortcut({
  match: (event) => isUndoKey(event, false),
  scope: 'record',
  enabled: () => isEditable.value && history.canUndo.value,
  action: history.undo,
})
useShortcut({
  match: (event) => isUndoKey(event, true),
  scope: 'record',
  enabled: () => isEditable.value && history.canRedo.value,
  action: history.redo,
})
useShortcut({
  match: (event) => getTabIndex(event) >= 0,
  enabled: (event) => isEditable.value && Boolean(TABS[getTabIndex(event)]),
  action: (event) => openTab(TABS[getTabIndex(event)].value),
})
</script>
