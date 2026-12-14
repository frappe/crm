import {
  assignCommand,
  assignToMeCommand,
  tabCommand,
  tabFlatCommands,
} from '@/components/CommandPalette/recordCommands'
import {
  ACTION_TITLES,
  getScriptCommands,
  sectionCommands,
  tabActionCommands,
} from '@/components/CommandPalette/recordSectionCommands'
import { getStatusIcon } from '@/composables/useRecordStatus'
import { flattenCommandActions } from '@/utils/commandPalette'
import { isConditionMet } from '@/utils/pageExtensions'
import { SHORTCUTS } from '@/utils/shortcuts'

/**
 * The generic record page's palette commands, in the page's order: status
 * and header, quick actions and image, people, side panel sections top to
 * bottom, tab actions, Go to tab, then the ⋯ menu. An action that is off is
 * there, greyed, with its reason. Rows with the same title show once.
 *
 * `context`: `group`, `doctype`, `docname`, `scriptContext` (what a script's
 * `commands(ctx)` gets), `status` ({ options, current, canSet, set }),
 * `nextActions` (workflow or Submit, Cancel, Amend), `save` (while unsaved),
 * `saveShortcut` (Mod+S saves on this page),
 * `headerButtons`, `headerComponents`, `quickActions`, `runQuickAction`,
 * `image` ({ hasImage, change, remove }), `assignees`, `canAssign`, `share`,
 * `sections`, `getLinkedList`, `onLinked`, `tabs` (a ref of `{ name, label,
 * iconLeft, value, action, linkedList }`), `changeTabTo`, `runTabAction`,
 * `logCall`, `insertEmailTemplate`, `menuActions` and `keys` (the record keys
 * as useRecordKeys takes them, while they work; their rows show them).
 */
export function genericRecordCommands(context) {
  return withoutRepeats([
    ...statusCommands(context),
    ...nextActionCommands(context),
    ...headerButtonCommands(context, primaryButtons(context)),
    ...saveCommands(context),
    ...context.headerComponents
      .filter((item) => item.commands)
      .flatMap((item) =>
        getScriptCommands(context, item, `header-${item.name || item.label}`),
      ),
    ...headerButtonCommands(context, otherButtons(context)),
    ...quickActionCommands(context),
    ...imageCommands(context),
    ...(context.canAssign
      ? [
          withKey(context, assignCommand(context), 'assign'),
          ...assignToMeCommand(context).map((command) =>
            withKey(context, command, 'assignToMe'),
          ),
        ]
      : []),
    ...shareCommands(context),
    ...context.sections.flatMap((section) => sectionCommands(context, section)),
    ...tabActionCommands(context),
    ...activityCommands(context),
    tabCommand(context),
    ...tabFlatCommands(context),
    ...menuCommands(context),
  ])
}

function id(context, suffix) {
  return `${context.group.toLowerCase()}-${suffix}`
}

// a row shows the record key that runs it, where it works now (`context.keys`)
function withKey(context, command, name) {
  return context.keys?.[name]?.isOn()
    ? { ...command, shortcut: SHORTCUTS[name] }
    : command
}

// a tab's + and a quick action may add the same thing; flat rows only show typed
function withoutRepeats(commands) {
  const seen = new Set()
  return commands.filter((command) => {
    if (command.hideWhenEmpty) return true
    const title = String(command.title).toLocaleLowerCase()
    if (seen.has(title)) return false
    seen.add(title)
    return true
  })
}

function statusCommands(context) {
  const { options, canSet } = context.status
  if (!canSet || !options.length) return []
  return [
    withKey(
      context,
      {
        id: id(context, 'status'),
        title: 'Change status',
        group: context.group,
        icon: 'circle-dot',
        children: async () => options.map((o) => statusRow(context, o)),
      },
      'status',
    ),
    // typing a status name sets it in one Enter, without drilling in
    ...options.map((option) => ({
      ...statusRow(context, option),
      id: id(context, `status-flat-${option.value}`),
      title: __('Set status: {0}', [option.label]),
      group: context.group,
      hideWhenEmpty: true,
      keywords: option.label,
    })),
  ]
}

function statusRow(context, option) {
  return {
    id: id(context, `status-${option.value}`),
    title: option.label,
    translate: false,
    icon: getStatusIcon(option.color),
    checked: option.value === context.status.current,
    perform: () => context.status.set(option.value),
  }
}

// workflow transitions, or Submit, Cancel and Amend; labels already translated
function nextActionCommands(context) {
  return context.nextActions.map((action) => ({
    id: id(context, `next-${action.label}`),
    title: action.label,
    translate: false,
    group: context.group,
    icon: action.icon || 'arrow-right',
    disabled: Boolean(action.disabled),
    subtitle: action.disabled ? action.reason : undefined,
    perform: action.onClick,
  }))
}

function saveCommands(context) {
  if (!context.save) return []
  return [
    {
      id: id(context, 'save'),
      title: 'Save',
      subtitle: __('Unsaved changes'),
      group: context.group,
      icon: 'save',
      keywords: 'store changes',
      ...(context.saveShortcut && { shortcut: SHORTCUTS.save }),
      perform: context.save,
    },
  ]
}

const primaryButtons = (context) =>
  context.headerButtons.filter((action) => action.primary)
const otherButtons = (context) =>
  context.headerButtons.filter((action) => !action.primary)

// a script's buttons; one that is off shows greyed, its tooltip the reason;
// one with its own key shows it where the page's keys work (`context.keys`)
export function headerButtonCommands(context, buttons) {
  return flattenCommandActions(buttons)
    .filter(
      (action) => action.label && action.onClick && isConditionMet(action),
    )
    .map((action) => ({
      id: id(context, `script-${action.label}`),
      title: action.label,
      group: context.group,
      icon: action.icon || 'zap',
      disabled: Boolean(action.disabled),
      subtitle: action.disabled ? action.tooltip || undefined : undefined,
      shortcut: context.keys ? action.shortcut : undefined,
      perform: () => action.onClick(() => {}),
    }))
}

// Copy link comes from the ⋯ menu
function quickActionCommands(context) {
  return context.quickActions
    .filter((action) => action.key !== 'copyLink')
    .map((action) => ({
      id: id(context, `quick-${action.key}`),
      title: ACTION_TITLES[action.key] || action.label,
      group: context.group,
      icon: action.icon,
      keywords: action.key === 'details' ? 'go to details fields' : undefined,
      shortcut: context.keys ? action.shortcut : undefined,
      perform: () => context.runQuickAction(action.key),
    }))
}

function imageCommands(context) {
  const { image } = context
  if (!image) return []
  return [
    {
      id: id(context, 'image'),
      title: image.hasImage ? 'Change image' : 'Upload image',
      group: context.group,
      icon: 'image',
      keywords: 'photo picture logo avatar',
      perform: image.change,
    },
    ...(image.hasImage
      ? [
          {
            id: id(context, 'image-remove'),
            title: 'Remove image',
            group: context.group,
            icon: 'image-off',
            keywords: 'photo picture logo avatar',
            perform: image.remove,
          },
        ]
      : []),
  ]
}

function shareCommands(context) {
  if (!context.share) return []
  return [
    {
      id: id(context, 'share'),
      title: 'Share',
      group: context.group,
      icon: 'share-2',
      keywords: 'permission access people',
      perform: context.share,
    },
  ]
}

// as the Lead and Deal pages had them, for a record that has calls or email
function activityCommands(context) {
  const commands = [
    context.logCall && {
      id: id(context, 'log-call'),
      title: 'Log a call',
      icon: 'phone',
      keywords: 'call log record',
      perform: context.logCall,
    },
    context.insertEmailTemplate && {
      id: id(context, 'email-template'),
      title: 'Insert email template',
      icon: 'notepad-text',
      keywords: 'saved reply canned response',
      perform: context.insertEmailTemplate,
    },
  ]
  return commands
    .filter(Boolean)
    .map((command) => ({ ...command, group: context.group }))
}

// the ⋯ menu's items, labels already translated, a section's items among
// them; a submenu is a second step
function menuCommands(context) {
  const actions = context.menuActions.flatMap((action) =>
    action.group ? action.options : [action],
  )
  return actions.map((action) => ({
    id: id(context, `menu-${action.label}`),
    title: action.label,
    translate: false,
    group: context.group,
    icon: action.icon,
    shortcut: context.keys ? action.shortcut : undefined,
    ...(action.submenu
      ? { children: async () => action.submenu.map(menuRow) }
      : { perform: action.onClick }),
  }))
}

function menuRow(action) {
  return {
    id: `menu-${action.label}`,
    title: action.label,
    translate: false,
    icon: action.icon,
    perform: action.onClick,
  }
}
