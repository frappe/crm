import { headerButtonCommands } from '@/components/CommandPalette/genericRecordCommands'
import {
  filterListCommand,
  flatFilterCommands,
  switchViewCommand,
} from '@/components/CommandPalette/listCommands'
import { BULK_ICONS } from '@/utils/bulkLayout'
import { SHORTCUTS } from '@/utils/shortcuts'

// what a bulk action does to "3 deals"; a script's or another keeps its label
// the keys the selection's Assign and Delete take (listSelectionKeys)
const BULK_KEYS = {
  assign: SHORTCUTS.assignSelection,
  delete: SHORTCUTS.deleteSelection,
}

const BULK_TITLES = {
  edit: 'Edit {0}',
  assign: 'Assign {0}',
  clear_assignment: 'Clear assignment of {0}',
  export: 'Export {0}',
  submit: 'Submit {0}',
  cancel: 'Cancel {0}',
  delete: 'Delete {0}',
}

/**
 * The generic list page's palette commands: while rows are selected, the
 * bulk bar's actions in a group of their own first ("3 selected"), then
 * what the header, toolbar and ⋯ menu offer, in a group named after the list.
 *
 * `context`: `group`, `doctype`, `noun` and `plural` (what one and several
 * records are called), `create`, `headerActions`, `openInDesk`, `viewGroups`
 * (the view menu), `viewActions` (the open view's, as menu groups),
 * `currentView`, `unsaved` ({ canSave, save, saveAsNew, discard }),
 * `filters` (as listCommands reads them), `flatFilterOptions`, `sort`
 * ({ options, current, set }), `split` ({ title, options, current, set }),
 * `controls` (the toolbar's popovers drawn, as `[name, title, icon]`) with
 * `openControl(name)`, `moreOptions`, `refresh`, `hasFilterKey` (F opens
 * the toolbar's Filter), `selection` ({ count, actions }) and `keys` (a
 * header action shows its own key; false on a phone, whose palette shows no keys).
 */
export function genericListCommands(context) {
  return [
    ...selectionCommands(context),
    ...createCommands(context),
    ...headerButtonCommands(context, context.headerActions),
    ...deskCommands(context),
    {
      ...switchViewCommand(context.doctype, context.group, context.viewGroups),
      shortcut: SHORTCUTS.switchView,
    },
    ...viewActionCommands(context),
    ...unsavedViewCommands(context),
    {
      ...filterListCommand(context.doctype, context.group, context.filters),
      ...(context.hasFilterKey && { shortcut: SHORTCUTS.filter }),
    },
    ...sortCommands(context),
    ...splitCommands(context),
    ...controlCommands(context),
    refreshCommand(context),
    ...moreCommands(context),
    ...flatFilterCommands(
      context.group,
      context.filters,
      context.flatFilterOptions,
    ),
  ]
}

function id(context, suffix) {
  return `list-${suffix}-${context.doctype}`
}

function row(context, suffix, fields) {
  return { id: id(context, suffix), group: context.group, ...fields }
}

function selectionCommands(context) {
  const { count, actions } = context.selection
  if (!count) return []
  const group = __('{0} selected', [count])
  const records = `${count} ${(count === 1 ? context.noun : context.plural).toLocaleLowerCase()}`
  return actions.map((action, index) => ({
    id: id(context, `bulk-${action.key}-${index}`),
    title: BULK_TITLES[action.key]
      ? __(BULK_TITLES[action.key], [records])
      : action.label,
    translate: false,
    group,
    icon: action.icon ?? BULK_ICONS[action.key] ?? 'zap',
    shortcut: BULK_KEYS[action.key],
    perform: action.onClick,
  }))
}

function createCommands(context) {
  if (!context.create) return []
  return [
    row(context, 'create', {
      title: __('New {0}', [context.noun]),
      translate: false,
      icon: 'plus',
      primary: true,
      keywords: 'create add',
      shortcut: SHORTCUTS.create,
      perform: context.create,
    }),
  ]
}

function deskCommands(context) {
  if (!context.openInDesk) return []
  return [
    row(context, 'desk', {
      title: 'Open in Desk',
      icon: 'external-link',
      perform: context.openInDesk,
    }),
  ]
}

// the open view's Duplicate, Set as default, Edit, Pin, Make public, Delete
function viewActionCommands(context) {
  const options = context.viewActions.flatMap((group) => group.options || [])
  if (!options.length) return []
  return [
    row(context, 'view-actions', {
      title: 'View actions',
      subtitle: context.currentView,
      icon: 'settings-2',
      keywords: 'saved view default pin public duplicate delete',
      children: async () =>
        options.map((option) => ({
          id: id(context, `view-action-${option.label}`),
          title: option.label,
          translate: false,
          icon: option.icon,
          perform: option.onClick,
        })),
    }),
  ]
}

function unsavedViewCommands(context) {
  const { unsaved } = context
  if (!unsaved) return []
  const note = __('Unsaved changes')
  return [
    unsaved.canSave &&
      row(context, 'view-save', {
        title: 'Save view',
        subtitle: note,
        icon: 'save',
        perform: unsaved.save,
      }),
    row(context, 'view-save-new', {
      title: 'Save as new view',
      subtitle: note,
      icon: 'copy-plus',
      perform: unsaved.saveAsNew,
    }),
    row(context, 'view-discard', {
      title: 'Discard view changes',
      subtitle: note,
      icon: 'undo-2',
      perform: unsaved.discard,
    }),
  ].filter(Boolean)
}

function sortCommands(context) {
  const { options, current, set } = context.sort
  if (!options.length) return []
  const [first] = current
  const direction = first?.direction === 'asc' ? 'asc' : 'desc'
  return [
    row(context, 'sort', {
      title: 'Sort by',
      icon: 'arrow-down-up',
      primary: true,
      keywords: 'order',
      children: async () =>
        options.map((option) => ({
          id: id(context, `sort-${option.fieldname}`),
          title: option.label,
          checked: option.fieldname === first?.fieldname,
          perform: () => set([{ fieldname: option.fieldname, direction }]),
        })),
    }),
    first &&
      row(context, 'sort-reverse', {
        title: 'Reverse sort order',
        subtitle: direction === 'asc' ? __('Ascending') : __('Descending'),
        icon: 'arrow-up-down',
        keywords: 'ascending descending order',
        perform: () =>
          set([
            {
              fieldname: first.fieldname,
              direction: direction === 'asc' ? 'desc' : 'asc',
            },
          ]),
      }),
  ].filter(Boolean)
}

// Group by's field, or the Kanban's column field
function splitCommands(context) {
  const { split } = context
  if (!split?.options.length) return []
  return [
    row(context, 'split', {
      title: split.title,
      icon: 'columns-3',
      children: async () =>
        split.options.map((field) => ({
          id: id(context, `split-${field.fieldname}`),
          title: field.label,
          checked: field.fieldname === split.current,
          perform: () => split.set(field.fieldname),
        })),
    }),
  ]
}

// the toolbar's popovers, where the page draws them
function controlCommands(context) {
  return context.controls.map(([name, title, icon]) =>
    row(context, `control-${name}`, {
      title,
      icon,
      perform: () => context.openControl(name),
    }),
  )
}

function refreshCommand(context) {
  return row(context, 'refresh', {
    title: 'Refresh list',
    icon: 'refresh-cw',
    keywords: 'reload',
    shortcut: SHORTCUTS.refresh,
    perform: context.refresh,
  })
}

// the toolbar's ⋯: Customize Quick Filter, Export, Import
function moreCommands(context) {
  return context.moreOptions.map((option) =>
    row(context, `more-${option.label}`, {
      title: option.label,
      translate: false,
      icon: option.icon,
      perform: option.onClick,
    }),
  )
}
