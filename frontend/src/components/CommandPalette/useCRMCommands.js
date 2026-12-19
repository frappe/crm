import {
  getCurrentScope,
  nextTick,
  onBeforeUnmount,
  shallowRef,
  watch,
  watchEffect,
} from 'vue'
import { toast } from 'frappe-ui'
import { useRoute } from 'vue-router'
import { useTelemetry } from '@framework/ui/telemetry'
import router from '@/router'
import { createInDialog } from '@/utils/recordDialog'
import { isPhone } from '@/composables/phone'
import { useUserMenu } from '@/composables/userMenu'
import { useSettingsTabs } from '@/components/Settings/settingsTabs'
import {
  commandPaletteCorrection,
  commandPaletteDepth,
  commandPaletteOpen,
  commandPaletteQuery,
  commandPaletteScope,
  commandPaletteSearching,
  commandPaletteWarming,
  getCommandPaletteContext,
  openCommandPaletteOn,
  setCommandPaletteProvider,
} from '@/composables/useCommandPalette'
import { useShortcut } from '@/composables/useKeyboardShortcuts'
import { SCOPE_GROUPS, SHORTCUTS } from '@/utils/shortcuts'
import { createFromList } from '@/utils/createRecord'
import { getSidebarSections } from '@/utils/navigation'
import {
  getDoctypeLabel,
  getDoctypeRoute,
  getRouteRecord,
} from '@/utils/doctypeRoutes'
import { requestListCreate } from '@/composables/listCreateRequest'
import { activityHashFor } from '@/utils/activityHash'
import { isDialogRecord } from '@/pageFiles/views'
import { activityCommand } from './activityCommands'
import { navigateCommands, pageViewCommands } from './navigateCommands'
import { getRecentItem, recentRows, recordRecent } from './paletteRecent'
import { askFlowCommands } from './askFlowCommands'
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
import TaskIcon from '@/components/Icons/TaskIcon.vue'
import LucideLoaderCircle from '~icons/lucide/loader-circle'
import { prettyDate } from '@/utils'
import { rememberRoute } from '@/utils/recentRecords'
import { getLoadedDocument } from '@/data/document'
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
  Commands: 120,
  Help: 100,
}

export function useCRMCommands() {
  const { capture } = useTelemetry()
  const { user } = sessionStore()
  const { isManager } = usersStore()
  const context = {
    capture,
    user,
    isManager,
    views: viewsStore(),
    settingsTabs: useSettingsTabs(),
    userMenu: useUserMenu(),
    search: createPaletteSearch(user),
    related: createRelatedRecords(),
    route: useRoute(),
    // other apps' commands, from their crm_pages/commands.js
    appCommands: shallowRef([]),
  }
  setCommandPaletteProvider(() => buildCommands(context))
  useShortcutsKey(context)
  installWatchers(context)
  loadAppCommands(context, getCurrentScope())
  usePaletteKeys({
    navigateRows: () =>
      navigationCommands(trackWith(context, null), context.views, []).filter(
        (command) => !command.hideWhenEmpty,
      ),
    createRows: () => createCommands(trackWith(context, null)),
    route: context.route,
  })
}

function buildCommands(context) {
  const scope = commandPaletteScope.value
  const tracked = trackWith(context, scope)
  const commands = scope
    ? scopedCommands(context, tracked, scope)
    : allCommands(context, tracked)
  const find = findCommand(
    commandPaletteQuery.value,
    getTextDoctype(scope, getPageDoctype(context.route), (doctype) =>
      Boolean(getDoctypeRoute(doctype)),
    ),
    searchableDoctypes.value,
  )
  return ordered([
    ...commands,
    ...(find ? [tracked(linked(find), 'find')] : []),
  ])
}

function allCommands(context, tracked) {
  const { search, views } = context
  const query = commandPaletteQuery.value
  const typed = Boolean(query.trim())
  const records = search.records(query)
  const navigate = navigationCommands(
    tracked,
    views,
    typed ? search.doctypes(query) : recentDoctypes(search),
  )
  const scopeRows = typedScopeCommands(navigate, query, tracked)
  const create = createCommands(tracked)
  const createTypes = createTypeRows(query, tracked)
  const settings = settingsCommands(context, tracked)
  const account = accountCommands(context, tracked)
  const apps = appRows(context, tracked)
  return [
    ...(typed ? [] : upcomingCommands(search.upcoming(), tracked)),
    ...pageViewRows(context, tracked, typed),
    ...pageScopeCommands(context, tracked, typed),
    ...contextualCommands(tracked),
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
    ),
  ]
}

// one doctype's records: its recent ones before any text, up to 20 found after
function scopedCommands(context, tracked, scope) {
  const { search } = context
  const query = commandPaletteQuery.value
  if (!query.trim()) {
    const recent = recentCommands(context, tracked, [], scope)
    return recent.length ? recent : [scopeHintCommand(scope)]
  }
  const records = search.records(query, scope)
  return [
    ...(search.hasRecordError(query, scope) ? [searchErrorCommand()] : []),
    ...recordRowCommands(
      records,
      query,
      tracked,
      recordOptions(context, scope),
    ),
    ...(!records.length && search.isSearchingRecords(query, scope)
      ? [searchingCommand('records', 'Searching records…', 'Records')]
      : []),
    ...createTextCommands(context, tracked, scope, records),
    ...askFlowCommands(query, context.route).map((command) =>
      tracked(command, 'ask-flow'),
    ),
  ]
}

function recordRowCommands(rows, query, tracked, options) {
  return recordCommands(rows, query, options).map((command) =>
    recordRow(command, tracked),
  )
}

// on a record page its ties rank first, as "This deal"; a close spelling's rows rank by it
function recordOptions(context, scope = null) {
  const record = getRouteRecord(context.route)
  return {
    related: context.related
      .rows(record)
      .filter((row) => !scope || row.doctype === scope),
    note: record ? __('This {0}', [getSentenceNoun(record.doctype)]) : '',
    correction: context.search.correction(commandPaletteQuery.value, scope),
  }
}

/**
 * Recent: the records and commands last run or opened, newest first. A record row
 * records itself again; a command's row is the live row, already tracked.
 */
function recentCommands(context, tracked, commands, scope = null) {
  const recent = context.search.recent(scope)
  if (!recent) return []
  return recentRows(recent.items, {
    ...recent,
    commands,
    titleOf: loadedTitle,
  }).map((row) => (row.record ? recordRow(row, tracked) : row))
}

// a list opened from a typed doctype name has no row before any text; Recent's needs one
function recentDoctypes(search) {
  const prefix = 'navigate-doctype-'
  const recent = search.recent()?.items || []
  return recent
    .filter((item) => item.command?.startsWith(prefix))
    .map((item) => ({ doctype: item.command.slice(prefix.length) }))
    .filter(({ doctype }) =>
      searchableDoctypes.value.some((row) => row.doctype === doctype),
    )
}

// the title of a record a page in this tab has loaded, by the field search names it by
function loadedTitle({ doctype, name }) {
  const field = searchableDoctypes.value.find(
    (row) => row.doctype === doctype,
  )?.title_field
  return (field && getLoadedDocument(doctype, name)?.[field]) || null
}

// On a list page, its pinned views first, above Search in.
function pageViewRows(context, tracked, typed) {
  const doctype = getListRouteDoctype(context.route)
  if (typed || !doctype) return []
  const resolve = (to) => router.resolve(to).fullPath
  return pageViewCommands(context.views.views.data || [], {
    doctype,
    current: context.route.query.view,
    group: getCommandPaletteContext()[0]?.group || getDoctypeLabel(doctype),
    rank: CONTEXT_RANK + 2,
    resolve,
  }).map((command) => tracked(linked(command), 'navigation'))
}

// a record row opens it; Right arrow (a phone's chevron) opens its actions
function recordRow(command, tracked) {
  const actions = recordActionsTab(command.record, command.to, {
    phone: isPhone.value,
    track: tracked,
  })
  return tracked(linked({ ...command, actions }), 'record')
}

// the CRM's people whose name holds the text, from the users already loaded
function personCommands(query, tracked) {
  const { users } = usersStore()
  const canRead = (doctype) =>
    searchableDoctypes.value.some((row) => row.doctype === doctype)
  return peopleRows(users.data?.crmUsers || [], query, ({ user }) =>
    personLevel(user, { canRead, track: tracked }),
  ).map((command) => tracked(command, 'person'))
}

// a row with a route opens it; the palette draws it as a link
function linked(command) {
  return { ...command, perform: () => router.push(command.to) }
}

// On a list or record page of a scopable doctype, the empty palette offers its search first.
function pageScopeCommands(context, tracked, typed) {
  const doctype = getPageDoctype(context.route)
  if (typed || !canScope(searchableDoctypes.value, doctype)) return []
  const group = getCommandPaletteContext()[0]?.group || getDoctypeLabel(doctype)
  // `/` searches in the list it is pressed on
  const shortcut = getListRouteDoctype(context.route) && SHORTCUTS.searchList
  const fields = {
    group,
    rank: CONTEXT_RANK + 1,
    ...(shortcut && { shortcut }),
  }
  return [tracked(scopeCommand(doctype, fields), 'scope')]
}

function typedScopeCommands(navigate, query, tracked) {
  const command = typedScopeCommand(navigate, query)
  return command ? [tracked(command, 'scope')] : []
}

// "create item": Create rows for any type the user may create
function createTypeRows(query, tracked) {
  return createTypeCommands(query, searchableDoctypes.value).map((command) =>
    tracked(
      { ...command, perform: () => createFromList(command.doctype) },
      'create-type',
    ),
  )
}

function createTextCommands(context, tracked, scope, records) {
  const text = commandPaletteQuery.value
  const { search } = context
  const create = (doctype, values) => {
    context.capture('command_palette_command_selected', {
      id: `create-text-${doctype}`,
      type: 'create-text',
    })
    return createFromList(doctype, values)
  }
  const command = getCreateTextCommand({
    text,
    records,
    isSettled:
      !search.isSearchingRecords(text, scope) &&
      !search.hasRecordError(text, scope),
    scope,
    pageDoctype: getPageDoctype(context.route),
    rows: searchableDoctypes.value,
    create,
  })
  return command ? [command] : []
}

// Only the untyped list is ranked; a rank bypasses matching.
function ordered(commands) {
  if (commandPaletteQuery.value.trim()) return commands
  return commands.map((command) =>
    command.rank != null
      ? command
      : {
          ...command,
          rank: GROUP_ORDER[command.group] ?? command.groupRank ?? 0,
        },
  )
}

// each run is counted; one that can run again from anywhere joins Recent after it ran
function trackWith(context, scope) {
  return (command, type) => ({
    ...command,
    perform: async () => {
      context.capture('command_palette_command_selected', {
        id: command.id,
        type,
        ...(scope && { scope }),
      })
      await command.perform?.()
      const item = getRecentItem(command, type)
      if (item) recordRecent(context.user, item)
    },
  })
}

// another app's commands run the same from any page; a group of its own sits with Commands
function appRows(context, tracked) {
  return context.appCommands.value.map((command) =>
    tracked({ ...command, groupRank: GROUP_ORDER.Commands }, 'app'),
  )
}

function helpCommands(context, tracked) {
  const command = getShortcutsCommand(context)
  return command ? [tracked(command, 'help')] : []
}

function getShortcutsCommand(context) {
  return shortcutsCommand({
    phone: isPhone.value,
    extra: [...getPageKeyRows(), ...context.appCommands.value],
  })
}

// the open page's script actions that name their own key, under "This page"
function getPageKeyRows() {
  return getCommandPaletteContext()
    .filter((row) => row.shortcut?.scope === 'page')
    .map((row) => ({
      title: row.title,
      icon: row.icon,
      shortcut: row.shortcut,
      group: SCOPE_GROUPS.page,
    }))
}

// "?" opens the palette on the shortcuts list, unless the user is typing or a dialog is open
function useShortcutsKey(context) {
  useShortcut({
    shortcut: SHORTCUTS.showShortcuts,
    action: async () => {
      const command = getShortcutsCommand(context)
      if (!command) return
      openCommandPaletteOn({ command })
    },
  })
}

/**
 * Loads the installed apps' palette commands once; a command's shortcut runs
 * it, unless a dialog (the palette too) is open.
 */
async function loadAppCommands(context, scope) {
  try {
    context.appCommands.value = getAppPaletteCommands(await getCommands())
  } catch (error) {
    console.error("CRM: could not load the apps' palette commands", error)
  }
  const rows = context.appCommands.value.filter((row) => row.shortcut)
  scope?.run(() =>
    rows.forEach((row) =>
      useShortcut({
        shortcut: row.shortcut,
        enabled: () => !commandPaletteOpen.value,
        whileTyping: true,
        action: () => runAppCommand(context, row),
      }),
    ),
  )
}

async function runAppCommand(context, row) {
  context.capture('command_palette_command_selected', {
    id: row.id,
    type: 'app-shortcut',
  })
  try {
    await row.perform()
  } catch (error) {
    console.error(`CRM: ${row.id} failed`, error)
    toast.error(__('Unable to run command'))
  }
}

function installWatchers(context) {
  const { route, search } = context
  watch(commandPaletteOpen, (open) => onVisibility(open, context), {
    immediate: true,
  })
  // a drill-down level lists its own commands, so it needs no search
  watch([commandPaletteQuery, commandPaletteScope], ([query, scope]) => {
    if (commandPaletteOpen.value && !commandPaletteDepth.value)
      search.search(query, scope)
  })
  watchEffect(() => {
    commandPaletteSearching.value =
      !commandPaletteDepth.value &&
      search.isSearchingRecords(
        commandPaletteQuery.value,
        commandPaletteScope.value,
      )
  })
  watchEffect(() => {
    commandPaletteCorrection.value = commandPaletteDepth.value
      ? null
      : search.correction(commandPaletteQuery.value, commandPaletteScope.value)
  })
  watchEffect(() => {
    commandPaletteWarming.value =
      commandPaletteOpen.value && search.isLoadingRecent()
  })
  watch(route, () => rememberRoute(route, context.user), { immediate: true })
  onBeforeUnmount(() => search.close())
}

function onVisibility(open, context) {
  if (!open) return context.search.close()
  context.capture('command_palette_opened')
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
}

function searchingCommand(id, title, group) {
  return {
    id: `${id}-searching`,
    title,
    group,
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

// a hit in a record that opens in a dialog, as a note, opens that record
function openActivity(hit) {
  if (isDialogRecord(hit.source_doctype))
    return router.push(getDoctypeRoute(hit.source_doctype, hit.source_name))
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
  const doctypeOf = (to) => getListRouteDoctype(router.resolve(to))
  return navigateCommands(
    sections,
    doctypes,
    resolve,
    doctypeOf,
    views.views.data || [],
  ).map((command) =>
    tracked(
      {
        ...linked(command),
        ...(canScope(searchableDoctypes.value, command.doctype) && {
          tab: scopeTab(command.doctype),
        }),
      },
      command.id.startsWith('navigate-doctype-') ? 'doctype' : 'navigation',
    ),
  )
}

function createCommands(tracked) {
  const custom = [
    createRouteCommand('lead', 'Lead', 'CRM Lead'),
    createRouteCommand('deal', 'Deal', 'CRM Deal'),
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
    perform: () => createInDialog(doctype),
  }))
  return [...custom, ...generic].map((item) => tracked(item, 'create'))
}

// opens the doctype's list page, then its create: CRM's own dialog
function createRouteCommand(id, title, doctype) {
  return {
    id: `create-${id}`,
    title: `Create ${title}`,
    group: 'Create',
    icon: 'plus',
    keywords: `new add ${id}`,
    async perform() {
      await router.push(getDoctypeRoute(doctype))
      // the page shown before unmounts first, so it never takes the ask
      await nextTick()
      requestListCreate(doctype)
    },
  }
}

function settingsCommands(context, tracked) {
  const { pages, settings } = getSettingsCommands(
    context.settingsTabs.tabs.value,
    { isManager: context.isManager(), phone: isPhone.value },
  )
  const track = (command) => tracked(command, 'settings')
  return [
    track({
      id: 'settings',
      title: 'Settings',
      group: 'Account',
      icon: 'settings',
      keywords: 'configure preferences',
      children: () => [...pages, ...settings].map(track),
    }),
    ...pages.map((command) => track(flatPageCommand(command))),
    ...settings.map(track),
  ]
}

// the avatar menu's rows; a drill-down's options are tracked as they open
function accountCommands(context, tracked) {
  const { account, logout } = context.userMenu
  const track = (command) =>
    tracked(
      command.children
        ? { ...command, children: () => command.children().map(track) }
        : command,
      'account',
    )
  return userMenuCommands([...account.value, logout]).map(track)
}
