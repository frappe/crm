import { call, frappeRequest } from 'frappe-ui'
import { nextTick, onBeforeUnmount, ref, watch } from 'vue'
import { useRoute } from 'vue-router'
import { useTelemetry } from '@framework/ui/telemetry'
import router from '@/router'
import { openSettings } from '@/composables/settings'
import { useBroadcast } from '@/composables/useBroadcast'
import { useDoctypeModal } from '@/composables/doctypeModal'
import { isWhatsAppInstalled } from '@/composables/whatsapp'
import {
  commandPaletteOpen,
  commandPaletteQuery,
  commandPaletteSearching,
  getCommandPaletteContext,
  setCommandPaletteProvider,
} from '@/composables/useCommandPalette'
import { getDoctypeIcon, getSidebarSections } from '@/utils/navigation'
import { getDoctypeRoute } from '@/utils/doctypeRoutes'
import { activityHashFor } from '@/utils/activityHash'
import { activityCommand } from './activityCommands'
import { navigateCommands } from './navigateCommands'
import { askFlowCommands } from './askFlowCommands'
<<<<<<< HEAD
=======
import { getAppPaletteCommands } from './appCommands'
import { shortcutsCommand } from './shortcutsList'
import { usePaletteKeys } from './paletteKeys'
import { getCommands } from '@/pageFiles/apps'
import { flatPageCommand, getSettingsCommands } from './settingsCommands'
import { userMenuCommands } from './userMenuCommands'
import { createPaletteSearch } from './paletteSearch'
import { createRelatedRecords } from './relatedRecords'
import { searchableDoctypes } from './searchableDoctypes'
import { exploreEntries, loadExploreCatalog, openExplore } from '@/data/explore'
import { searchExplore } from '@/utils/exploreSearch'
import {
  canScope,
  getListRouteDoctype,
  getPageDoctype,
  scopeCommand,
  scopeHintCommand,
  scopeTab,
  typedScopeCommand,
} from './paletteScope'
import { recordCommands } from './recordRows'
import { standardPageCommands } from './standardPageCommands'
import { doctypePageCommands } from './doctypePageCommands'
import { recordActionsTab } from './recordActionsLevel'
import { peopleRows } from './peopleCommands'
import { personLevel } from './personLevel'
import {
  createTypeCommands,
  findCommand,
  getCreateTextCommand,
  getSentenceNoun,
  getTextDoctype,
} from './typedTextCommands'
>>>>>>> a69b8d4 (feat: explore commands in the command palette)
import TaskIcon from '@/components/Icons/TaskIcon.vue'
import LucideLoaderCircle from '~icons/lucide/loader-circle'
import { prettyDate } from '@/utils'
import {
  readRecent,
  recentNamesByDoctype,
  rememberRoute,
  sortByRecency,
} from '@/utils/recentRecords'
import { formatTaskDue, isTaskOverdue } from '@/utils/task'
import { sessionStore } from '@/stores/session'
import { sidebarItems } from '@/stores/sidebar'
import { viewsStore } from '@/stores/views'
import { usersStore } from '@/stores/users'

// Contextual groups are named after the page ('Lead', 'List'), not listed below.
const CONTEXT_RANK = 350
const GROUP_ORDER = {
  Upcoming: 400,
  Recent: 300,
  Create: 250,
  Navigate: 200,
  Account: 150,
}

const SETTINGS_SECTIONS = [
  {
    title: 'My settings',
    pages: [
      ['Profile', 'circle-user'],
      ['Preferences', 'sliders-horizontal'],
      ['Templates', 'notepad-text'],
      ['Telephony', 'phone'],
    ],
  },
  {
    title: 'Workspace',
    manager: true,
    pages: [
      ['General', 'settings'],
      ['Brand', 'palette'],
      ['Dashboard', 'layout-dashboard'],
      ['Defaults', 'list-checks'],
      ['App menu', 'menu', 'customize dropdown logo links'],
    ],
  },
  {
    title: 'Team',
    manager: true,
    pages: [
      ['Users', 'users'],
      ['Invite User', 'user-plus'],
      ['Sales Hierarchy', 'network'],
      ...(window.has_automation_engine
        ? [['Workflow Automations', 'workflow']]
        : []),
      ['Assignment Rules', 'git-branch'],
    ],
  },
  {
    title: 'Integrations',
    manager: true,
    pages: [
      ['SLA Policies', 'timer'],
      ['Accounts', 'at-sign'],
      ['ERPNext', 'blocks'],
      ['Lead Syncing', 'refresh-cw'],
    ],
  },
]

export function useCRMCommands() {
  const { capture } = useTelemetry()
  const { emit } = useBroadcast()
  const { showModal } = useDoctypeModal()
  const { user } = sessionStore()
  const { isManager } = usersStore()
  const state = createSearchState()
  const context = {
    capture,
    emit,
    showModal,
    user,
    isManager,
    views: viewsStore(),
    whatsappInstalled: isWhatsAppInstalled,
    state,
    route: useRoute(),
  }
  setCommandPaletteProvider(() => buildCommands(context))
  installWatchers(context)
}

function createSearchState() {
  return {
    records: ref([]),
    doctypes: ref([]),
    activity: ref([]),
    activitySearching: ref(false),
    recent: ref([]),
    upcoming: ref([]),
    error: ref(false),
    requestId: 0,
    timer: null,
  }
}

function buildCommands(context) {
  const {
    capture,
    emit,
    showModal,
    isManager,
    whatsappInstalled,
    state,
    views,
  } = context
  const tracked = trackWith(capture)
  return ordered([
    ...(commandPaletteQuery.value.trim()
      ? []
      : upcomingCommands(state.upcoming.value, tracked)),
    ...contextualCommands(tracked),
<<<<<<< HEAD
    ...navigationCommands(tracked, views, state.doctypes.value),
    ...createCommands(tracked, emit, showModal),
    ...settingsCommands(tracked, isManager, whatsappInstalled.value),
    ...(state.error.value ? [searchErrorCommand()] : []),
    ...state.recent.value.map((item) => recordCommand(item, 'Recent', tracked)),
    ...state.records.value.map((item) =>
      recordCommand(item, 'Records', tracked),
=======
    ...[
      ...standardPageCommands(context.route),
      ...doctypePageCommands(context.route),
    ].map((command) => tracked(linked(command), 'contextual')),
    ...navigate,
    ...scopeRows,
    ...create,
    ...createTypes,
    ...settings,
    ...account,
    ...apps,
    ...helpCommands(context, tracked),
    ...exploreCommands(tracked),
    ...(search.hasRecordError(query) ? [searchErrorCommand()] : []),
    // the rows a recent command can be: they run the same from any page
    ...(typed
      ? []
      : recentCommands(context, tracked, [
          ...navigate,
          ...create,
          ...settings,
          ...account,
          ...apps,
        ])),
    ...recordRowCommands(records, query, tracked, recordOptions(context)),
    ...personCommands(query, tracked),
    ...(!records.length && search.isSearchingRecords(query)
      ? [searchingCommand('records', 'Searching records…', 'Records')]
      : []),
    ...search
      .activity(query)
      .map((hit) => tracked(activityCommand(hit, openActivity), 'activity')),
    ...(search.isSearchingActivity(query)
      ? [searchingCommand('activity', 'Searching activity…', 'In activity')]
      : []),
    // text that names a record type asks for its list or a new one, not a record of that name
    ...(scopeRows.length || createTypes.length
      ? []
      : createTextCommands(context, tracked, null, records)),
    ...askFlowCommands(query, context.route).map((command) =>
      tracked(command, 'ask-flow'),
>>>>>>> a69b8d4 (feat: explore commands in the command palette)
    ),
    ...state.activity.value.map((hit) =>
      tracked(activityCommand(hit, openActivity), 'activity'),
    ),
    ...(state.activitySearching.value ? [activitySearchingCommand()] : []),
    ...askFlowCommands(commandPaletteQuery.value, context.route).map(
      (command) => tracked(command, 'ask-flow'),
    ),
  ])
}

// Only the untyped list is ranked; a rank bypasses matching.
function ordered(commands) {
  if (commandPaletteQuery.value.trim()) return commands
  return commands.map((command) =>
    command.rank != null
      ? command
      : { ...command, rank: GROUP_ORDER[command.group] ?? 0 },
  )
}

function trackWith(capture) {
  return (command, type) => ({
    ...command,
    perform: async () => {
      capture('command_palette_command_selected', { id: command.id, type })
      await command.perform?.()
    },
  })
}

function installWatchers(context) {
  const { route } = context
  watch(commandPaletteOpen, (open) => onVisibility(open, context))
  watch(commandPaletteQuery, (query) => scheduleSearch(query, context))
  watch(route, () => rememberRoute(route, context.user), { immediate: true })
  onBeforeUnmount(() => clearTimeout(context.state.timer))
}

function onVisibility(open, context) {
  if (!open) return
  context.capture('command_palette_opened')
<<<<<<< HEAD
  fetchRecords(commandPaletteQuery.value, context)
=======
  context.search.open()
  context.search.search(commandPaletteQuery.value, commandPaletteScope.value)
  context.related.load(getRouteRecord(context.route))
  loadExploreCatalog().catch((error) =>
    console.error('Could not load CRM guides', error),
  )
}

function exploreCommands(tracked) {
  const query = commandPaletteQuery.value.trim()
  const home = {
    id: 'explore-crm',
    title: 'Explore CRM',
    icon: 'compass',
    group: 'Navigate',
    keywords: 'help documentation knowledge base features guides whats new',
    perform: () => openExplore(),
  }
  const entries = query
    ? searchExplore(
        (exploreEntries.value || []).filter((e) => e.kind !== 'release'),
        query,
      ).slice(0, 4)
    : []
  return [home, ...entries.map((entry) => exploreCommand(entry, query))].map(
    (command) => tracked(command, 'explore'),
  )
}

function exploreCommand(entry, query) {
  return {
    id: `explore-${entry.id}`,
    title: entry.title,
    translate: false,
    subtitle: entry.summary,
    icon: 'book-open',
    group: 'Explore CRM',
    keywords: [query, ...entry.keywords].join(' '),
    weight: 0.65,
    perform: () => openExplore(entry.id),
  }
>>>>>>> a69b8d4 (feat: explore commands in the command palette)
}

function scheduleSearch(query, context) {
  clearTimeout(context.state.timer)
  context.state.requestId++
  commandPaletteSearching.value = query.trim().length >= 2
  if (!query.trim()) return fetchRecords('', context)
  if (query.trim().length < 2) return clearMatches(context.state)
  context.state.timer = setTimeout(() => fetchRecords(query, context), 180)
}

// Records come first; the activity index is slower, so its hits follow on their own.
async function fetchRecords(query, context) {
  const currentRequest = ++context.state.requestId
  const isCurrent = () => currentRequest === context.state.requestId
  const recent = readRecent(context.user)
  fetchActivity(query, context.state, isCurrent)
  try {
    const data = await call('crm.api.command_palette.search', {
      query,
      recent_names: JSON.stringify(recentNamesByDoctype(recent)),
      include_activity: false,
    })
    if (!isCurrent()) return
    commandPaletteSearching.value = false
    context.state.error.value = false
    context.state.records.value = data.matches || []
    context.state.doctypes.value = data.doctypes || []
    context.state.recent.value = sortByRecency(data.recent || [], recent)
    context.state.upcoming.value = data.upcoming || []
  } catch (error) {
    if (currentRequest !== context.state.requestId) return
    commandPaletteSearching.value = false
    context.state.error.value = true
    clearMatches(context.state)
    console.error('Command palette record search failed', error)
  }
}

async function fetchActivity(query, state, isCurrent) {
  state.activity.value = []
  state.activitySearching.value = query.trim().length >= 2
  if (!state.activitySearching.value) return
  try {
    const hits = await frappeRequest({
      url: 'crm.api.command_palette.search_activity',
      method: 'GET',
      params: { query },
    })
    if (isCurrent()) state.activity.value = hits || []
  } catch (error) {
    // the records still show; only the activity group is missing
    if (isCurrent())
      console.error('Command palette activity search failed', error)
  } finally {
    if (isCurrent()) state.activitySearching.value = false
  }
}

function clearMatches(state) {
  state.records.value = []
  state.doctypes.value = []
  state.activity.value = []
  state.activitySearching.value = false
}

function activitySearchingCommand() {
  return {
    id: 'activity-searching',
    title: 'Searching activity…',
    group: 'In activity',
    icon: LucideLoaderCircle,
    spin: true,
    rank: 0,
    disabled: true,
  }
}

function searchErrorCommand() {
  return {
    id: 'record-search-error',
    title: 'Record search is unavailable',
    subtitle: 'Try again shortly',
    group: 'Records',
    icon: 'circle-alert',
    disabled: true,
  }
}

function upcomingCommands(items, tracked) {
  return items.map((item) =>
    tracked(
      {
        id: `upcoming-${item.kind}-${item.name}`,
        title: item.title,
        translate: false,
        group: 'Upcoming',
        icon: item.kind === 'task' ? TaskIcon : 'timer',
        subtitle: __(item.label),
        badge: dueBadge(item),
        badgeClass: isOverdue(item) ? 'text-ink-red-7' : 'text-ink-gray-5',
        perform: () =>
          router.push(
            getDoctypeRoute(item.reference_doctype, item.reference_name),
          ),
      },
      'upcoming',
    ),
  )
}

function isOverdue(item) {
  return isTaskOverdue({ due_date: item.due, all_day: item.all_day })
}

function dueBadge(item) {
  const due = item.all_day
    ? formatTaskDue({ due_date: item.due, all_day: 1 })
    : prettyDate(item.due, true)
  return isOverdue(item) ? __('{0} overdue', [due]) : due
}

function openActivity(hit) {
  const route = getDoctypeRoute(hit.parent_doctype, hit.parent_name)
  router.push({ ...route, hash: activityHashFor(hit) })
}

// Context outranks the generic list, but weight never excludes a real match.
function contextualCommands(tracked) {
  const typed = Boolean(commandPaletteQuery.value.trim())
  return getCommandPaletteContext().map((item) =>
    tracked(
      typed
        ? { ...item, weight: item.weight ?? 1.4 }
        : { ...item, rank: item.rank ?? CONTEXT_RANK },
      'contextual',
    ),
  )
}

function navigationCommands(tracked, views, doctypes) {
  const sections = getSidebarSections(sidebarItems.value, views)
  const resolve = (to) => router.resolve(to).fullPath
  return navigateCommands(sections, doctypes, resolve).map((command) =>
    tracked(
      { ...command, perform: () => router.push(command.to) },
      command.id.startsWith('navigate-doctype-') ? 'doctype' : 'navigation',
    ),
  )
}

function createCommands(tracked, emit, showModal) {
  const custom = [
    createRouteCommand('lead', 'Lead', 'Leads', 'trigger_lead_create', emit),
    createRouteCommand('deal', 'Deal', 'Deals', 'trigger_deal_create', emit),
  ]
  const generic = [
    ['contact', 'Contact', 'Contact'],
    ['organization', 'Organization', 'CRM Organization'],
    ['note', 'Note', 'FCRM Note'],
    ['task', 'Task', 'CRM Task'],
  ].map(([id, title, doctype]) => ({
    id: `create-${id}`,
    title: `Create ${title}`,
    group: 'Create',
    icon: 'plus',
    keywords: `new add ${id}`,
    perform: () => showModal({ doctype, title }),
  }))
  return [...custom, ...generic].map((item) => tracked(item, 'create'))
}

function createRouteCommand(id, title, route, event, emit) {
  return {
    id: `create-${id}`,
    title: `Create ${title}`,
    group: 'Create',
    icon: 'plus',
    keywords: `new add ${id}`,
    async perform() {
      await router.push({ name: route })
      await nextTick()
      emit(event, true)
    },
  }
}

function settingsCommands(tracked, isManager, whatsappInstalled) {
  return [
    tracked(
      {
        id: 'settings',
        title: 'Settings',
        group: 'Account',
        icon: 'settings',
        keywords: 'configure preferences',
        children: () =>
          settingsChildren(tracked, isManager(), whatsappInstalled),
      },
      'settings',
    ),
    ...flatSettingsCommands(tracked, isManager(), whatsappInstalled),
  ]
}

// One row per settings page, so typing "brand" opens it in one Enter.
function flatSettingsCommands(tracked, isManager, whatsappInstalled) {
  return settingsChildren(tracked, isManager, whatsappInstalled).map(
    (command) => ({
      ...command,
      id: `${command.id}-flat`,
      subtitle: __(command.group),
      group: 'Settings',
      hideWhenEmpty: true,
      weight: 0.7,
    }),
  )
}

function settingsChildren(tracked, isManager, whatsappInstalled) {
  const sections = SETTINGS_SECTIONS.filter(
    (section) => isManager || !section.manager,
  )
  const commands = sections.flatMap((section) =>
    section.pages.map(([page, icon, keywords]) =>
      settingsChild(page, icon, section.title, keywords),
    ),
  )
  if (isManager && whatsappInstalled) {
    commands.push(settingsChild('WhatsApp', 'message-circle', 'Integrations'))
  }
  return commands.map((command) => tracked(command, 'settings'))
}

function settingsChild(page, icon, group, keywords = '') {
  return {
    id: `settings-${page}`,
    title: page,
    group,
    icon,
    keywords: `configure settings ${page} ${keywords}`.trim(),
    perform: () => openSettings(page),
  }
}

function recordCommand(record, group, tracked) {
  return tracked(
    {
      id: `record-${record.doctype}-${record.name}`,
      title: record.title,
      // The server matched these on fields the title may not contain.
      keywords: record.keywords,
      translate: false,
      subtitle: record.doctype.replace('CRM ', ''),
      group,
      icon:
        group === 'Recent'
          ? 'clock'
          : getDoctypeIcon(record.doctype) || 'file-text',
      perform: () => router.push(getDoctypeRoute(record.doctype, record.name)),
    },
    'record',
  )
}
