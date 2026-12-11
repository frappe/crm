import { nextTick, onBeforeUnmount, watch, watchEffect } from 'vue'
import { useRoute } from 'vue-router'
import { useTelemetry } from '@framework/ui/telemetry'
import router from '@/router'
import { openSettings } from '@/composables/settings'
import { createInDialog } from '@/utils/recordDialog'
import { isWhatsAppInstalled } from '@/composables/whatsapp'
import {
  commandPaletteDepth,
  commandPaletteOpen,
  commandPaletteQuery,
  commandPaletteScope,
  commandPaletteSearching,
  getCommandPaletteContext,
  setCommandPaletteProvider,
} from '@/composables/useCommandPalette'
import { createFromList } from '@/utils/createRecord'
import { getSidebarSections } from '@/utils/navigation'
import { getDoctypeLabel, getDoctypeRoute } from '@/utils/doctypeRoutes'
import { requestListCreate } from '@/composables/listCreateRequest'
import { activityHashFor } from '@/utils/activityHash'
import { isDialogRecord } from '@/pageFiles/views'
import { activityCommand } from './activityCommands'
import { navigateCommands } from './navigateCommands'
import { askFlowCommands } from './askFlowCommands'
import { createPaletteSearch } from './paletteSearch'
import { searchableDoctypes } from './searchableDoctypes'
import {
  canScope,
  getListRouteDoctype,
  getPageDoctype,
  scopeCommand,
  scopeHintCommand,
  scopeTab,
  typedScopeCommand,
} from './paletteScope'
import { recordCommand, recordCommands } from './recordRows'
import {
  findCommand,
  getCreateTextCommand,
  getTextDoctype,
} from './typedTextCommands'
import TaskIcon from '@/components/Icons/TaskIcon.vue'
import LucideLoaderCircle from '~icons/lucide/loader-circle'
import { prettyDate } from '@/utils'
import { rememberRoute } from '@/utils/recentRecords'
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
      ['Workflow Automations', 'workflow'],
      ['Assignment Rules', 'git-branch'],
    ],
  },
  {
    title: 'Integrations',
    manager: true,
    pages: [
      ['SLA Policies', 'timer'],
      ['Business Holidays', 'briefcase'],
      ['Accounts', 'at-sign'],
      ['ERPNext', 'blocks'],
      ['Lead Syncing', 'refresh-cw'],
    ],
  },
]

export function useCRMCommands() {
  const { capture } = useTelemetry()
  const { user } = sessionStore()
  const { isManager } = usersStore()
  const context = {
    capture,
    user,
    isManager,
    views: viewsStore(),
    whatsappInstalled: isWhatsAppInstalled,
    search: createPaletteSearch(user),
    route: useRoute(),
  }
  setCommandPaletteProvider(() => buildCommands(context))
  installWatchers(context)
}

function buildCommands(context) {
  const scope = commandPaletteScope.value
  const tracked = trackWith(context.capture, scope)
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
  const { isManager, whatsappInstalled, search, views } = context
  const query = commandPaletteQuery.value
  const typed = Boolean(query.trim())
  const records = search.records(query)
  const navigate = navigationCommands(tracked, views, search.doctypes(query))
  const scopeRows = typedScopeCommands(navigate, query, tracked)
  return [
    ...(typed ? [] : upcomingCommands(search.upcoming(), tracked)),
    ...pageScopeCommands(context, tracked, typed),
    ...contextualCommands(tracked),
    ...navigate,
    ...scopeRows,
    ...createCommands(tracked),
    ...settingsCommands(tracked, isManager, whatsappInstalled.value),
    ...(search.hasRecordError(query) ? [searchErrorCommand()] : []),
    ...(typed ? [] : search.recent()).map((row) =>
      tracked(linked(recordCommand(row, 'Recent')), 'record'),
    ),
    ...recordRowCommands(records, query, tracked),
    ...(!records.length && search.isSearchingRecords(query)
      ? [searchingCommand('records', 'Searching records…', 'Records')]
      : []),
    ...search
      .activity(query)
      .map((hit) => tracked(activityCommand(hit, openActivity), 'activity')),
    ...(search.isSearchingActivity(query)
      ? [searchingCommand('activity', 'Searching activity…', 'In activity')]
      : []),
    // text that names a record type asks for its list, not a record of that name
    ...(scopeRows.length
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
    const recent = search.recent(scope)
    return recent.length
      ? recent.map((row) =>
          tracked(linked(recordCommand(row, 'Recent')), 'record'),
        )
      : [scopeHintCommand(scope)]
  }
  const records = search.records(query, scope)
  return [
    ...(search.hasRecordError(query, scope) ? [searchErrorCommand()] : []),
    ...recordRowCommands(records, query, tracked),
    ...(!records.length && search.isSearchingRecords(query, scope)
      ? [searchingCommand('records', 'Searching records…', 'Records')]
      : []),
    ...createTextCommands(context, tracked, scope, records),
    ...askFlowCommands(query, context.route).map((command) =>
      tracked(command, 'ask-flow'),
    ),
  ]
}

function recordRowCommands(rows, query, tracked) {
  return recordCommands(rows, query).map((command) =>
    tracked(linked(command), 'record'),
  )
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
  return [
    tracked(scopeCommand(doctype, { group, rank: CONTEXT_RANK + 1 }), 'scope'),
  ]
}

function typedScopeCommands(navigate, query, tracked) {
  const command = typedScopeCommand(navigate, query)
  return command ? [tracked(command, 'scope')] : []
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
      : { ...command, rank: GROUP_ORDER[command.group] ?? 0 },
  )
}

function trackWith(capture, scope) {
  return (command, type) => ({
    ...command,
    perform: async () => {
      capture('command_palette_command_selected', {
        id: command.id,
        type,
        ...(scope && { scope }),
      })
      await command.perform?.()
    },
  })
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
  watch(route, () => rememberRoute(route, context.user), { immediate: true })
  onBeforeUnmount(() => search.close())
}

function onVisibility(open, context) {
  if (!open) return context.search.close()
  context.capture('command_palette_opened')
  context.search.open()
  context.search.search(commandPaletteQuery.value, commandPaletteScope.value)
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
  return navigateCommands(sections, doctypes, resolve, doctypeOf).map(
    (command) =>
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
    // the page's own other words, each shown when it is what matched
    aliases: keywords ? keywords.split(' ') : undefined,
    perform: () => openSettings(page),
  }
}
