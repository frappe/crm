import { headerButtonCommands } from '@/components/CommandPalette/genericRecordCommands'
import {
  filterListCommand,
  flatFilterCommands,
  switchViewCommand,
} from '@/components/CommandPalette/listCommands'
import { BULK_ICONS } from '@/utils/bulkLayout'

// what a bulk action does to "3 deals"; a script's or another keeps its label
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
 * `openControl(name)`, `moreOptions`, `refresh` and `selection`
 * ({ count, actions }), and `summary` on a Summary view (see
 * useSummaryView's getPaletteSummary), whose order replaces the sort.
 */
export function genericListCommands(context) {
  return [
    ...selectionCommands(context),
    ...createCommands(context),
    ...headerButtonCommands(context, context.headerActions),
    ...deskCommands(context),
    switchViewCommand(context.doctype, context.group, context.viewGroups),
    ...viewActionCommands(context),
    ...unsavedViewCommands(context),
    filterListCommand(context.doctype, context.group, context.filters),
    ...summaryCommands(context),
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
      keywords: 'create add',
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
  if (!context.sort) return []
  const { options, current, set } = context.sort
  if (!options.length) return []
  const [first] = current
  const direction = first?.direction === 'asc' ? 'asc' : 'desc'
  return [
    row(context, 'sort', {
      title: 'Sort by',
      icon: 'arrow-down-up',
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

// a Summary view's Add a value, Group by and Sort by, from its menus
function summaryCommands(context) {
  const { summary } = context
  if (!summary) return []
  const menu = (suffix, fields, options) =>
    row(context, suffix, {
      ...fields,
      children: async () => getMenuCommands(context, suffix, options),
    })
  return [
    summary.addValue.length &&
      menu(
        'summary-value',
        {
          title: 'Add a value',
          icon: 'plus',
          keywords: 'sum average min max total summary',
        },
        summary.addValue,
      ),
    menu(
      'summary-group',
      {
        title: 'Group by',
        subtitle: summary.groupLabel,
        icon: 'group',
        keywords: 'summary',
      },
      summary.groupBy,
    ),
    menu(
      'summary-order',
      {
        title: 'Sort by',
        subtitle: summary.orderLabel,
        icon: 'arrow-up-down',
        keywords: 'order summary',
      },
      summary.orders,
    ),
  ].filter(Boolean)
}

/** Dropdown options as palette rows: groups flattened, a submenu a second step. */
function getMenuCommands(context, prefix, options) {
  const items = options.flatMap((option) => option.options || [option])
  return items
    .filter((item) => !item.disabled)
    .map((item, index) => {
      const suffix = `${prefix}-${index}`
      return {
        id: id(context, suffix),
        title: item.label,
        translate: false,
        checked: !!item.selected,
        ...(item.submenu
          ? {
              children: async () =>
                getMenuCommands(context, suffix, item.submenu),
            }
          : { perform: item.onClick }),
      }
    })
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
