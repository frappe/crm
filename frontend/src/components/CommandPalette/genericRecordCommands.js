import {
  assignCommand,
  assignToMeCommand,
  tabCommand,
  tabFlatCommands,
} from '@/components/CommandPalette/recordCommands'
import { getStatusIcon } from '@/composables/useRecordStatus'
import { flattenCommandActions } from '@/utils/commandPalette'
import { isConditionMet } from '@/utils/pageExtensions'

// the palette's words for the side panel's quick actions; Copy link comes from the … menu
const QUICK_ACTION_TITLES = { email: 'Send email', comment: 'Add comment' }

/**
 * The generic record page's palette commands, made from what its header and
 * side panel offer: the status, assignees, quick actions, tabs, script
 * buttons and the … menu. `context`: `group`, `doctype`, `docname`,
 * `assignees`, `canAssign`, `status` ({ options, current, canSet, set }),
 * `tabs` (a ref of `{ name, label, iconLeft, value }`), `changeTabTo`,
 * `quickActions`, `runQuickAction`, `headerButtons` and `menuActions`.
 */
export function genericRecordCommands(context) {
  return [
    ...statusCommands(context),
    ...(context.canAssign
      ? [assignCommand(context), ...assignToMeCommand(context)]
      : []),
    ...quickActionCommands(context),
    tabCommand(context),
    ...tabFlatCommands(context),
    ...scriptCommands(context),
    ...menuCommands(context),
  ]
}

function id(context, suffix) {
  return `${context.group.toLowerCase()}-${suffix}`
}

function statusCommands(context) {
  const { options, canSet } = context.status
  if (!canSet || !options.length) return []
  return [
    {
      id: id(context, 'status'),
      title: 'Change status',
      group: context.group,
      icon: 'circle-dot',
      children: async () => options.map((o) => statusRow(context, o)),
    },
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

function quickActionCommands(context) {
  return context.quickActions
    .filter((action) => action.key !== 'copyLink')
    .map((action) => ({
      id: id(context, `quick-${action.key}`),
      title: QUICK_ACTION_TITLES[action.key] || action.label,
      group: context.group,
      icon: action.icon,
      perform: () => context.runQuickAction(action.key),
    }))
}

function scriptCommands(context) {
  return flattenCommandActions(context.headerButtons)
    .filter(
      (action) =>
        action.label &&
        action.onClick &&
        !action.disabled &&
        isConditionMet(action),
    )
    .map((action, index) => ({
      id: id(context, `script-${index}-${action.label}`),
      title: action.label,
      group: context.group,
      icon: action.icon || 'zap',
      perform: () => action.onClick(() => {}),
    }))
}

// the … menu's items, labels already translated; a submenu (Edit layout) stays there
function menuCommands(context) {
  return context.menuActions
    .filter((action) => !action.submenu)
    .map((action) => ({
      id: id(context, `menu-${action.label}`),
      title: action.label,
      translate: false,
      group: context.group,
      icon: action.icon,
      perform: action.onClick,
    }))
}
