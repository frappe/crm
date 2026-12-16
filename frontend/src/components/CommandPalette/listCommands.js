import { commandPaletteOpen } from '@/composables/useCommandPalette'
import {
  FILTERABLE_FIELDTYPES,
  commandFilterOptions,
} from '@/utils/commandPalette'
import { ref, watch } from 'vue'

/**
 * A list page's Switch view, Filter list and flat filter rows, shared by the
 * generic list page and the older list pages. `filters` reads and sets the
 * list's filters: `getQuick()` (the quick filter fields), `loadOthers()`
 * (every filterable field), `getValue(field)`, `apply(field, value)`,
 * `isFiltered()` and `clear()`.
 */
export function switchViewCommand(doctype, group, viewGroups) {
  return {
    id: `list-views-${doctype}`,
    title: 'Switch view',
    group,
    icon: 'panels-top-left',
    keywords: 'saved view kanban group by',
    children: async () => viewCommands(viewGroups),
  }
}

// a view menu's options that open a view or act, the open view ticked
function viewCommands(viewGroups) {
  return viewGroups
    .flatMap((group) => group.options || [])
    .filter((item) => item.onClick && (!item.condition || item.condition()))
    .map((item, index) => ({
      id: `list-view-${index}-${item.name || item.label}`,
      title: item.label,
      translate: false,
      icon: item.icon,
      checked: item.selected,
      perform: item.onClick,
    }))
}

export function filterListCommand(doctype, group, filters) {
  return {
    id: `list-filters-${doctype}`,
    title: 'Filter list',
    group,
    icon: 'list-filter',
    primary: true,
    placeholder: 'Filter by field',
    children: async () => filterCommands(doctype, filters),
  }
}

async function filterCommands(doctype, filters) {
  const quick = filters.getQuick().filter(isFilterableField)
  const configured = new Set(quick.map((field) => field.fieldname))
  const others = (await filters.loadOthers()).filter(
    (field) => isFilterableField(field) && !configured.has(field.fieldname),
  )
  return [
    ...(filters.isFiltered()
      ? [
          {
            id: `list-filter-clear-${doctype}`,
            title: 'Clear all filters',
            icon: 'filter-x',
            perform: filters.clear,
          },
        ]
      : []),
    ...quick.map((field) => fieldCommand(filters, field, 'Quick filters')),
    ...others.map((field) => fieldCommand(filters, field, 'All fields')),
  ]
}

function fieldCommand(filters, field, group) {
  return {
    id: `list-filter-${field.fieldname}`,
    title: field.label,
    group,
    icon: 'list-filter',
    children: async () => {
      const options = await commandFilterOptions(field)
      const current = filters.getValue(field)
      return options.map((option) => ({
        id: `list-filter-${field.fieldname}-${option.value}`,
        title: option.label,
        translate: false,
        checked: current === option.value,
        perform: () => filters.apply(field, option.value),
      }))
    },
  }
}

/** One row per quick filter value, so typing "qualified" applies it in one Enter. */
export function flatFilterCommands(group, filters, optionsByField) {
  return filters
    .getQuick()
    .filter(isFilterableField)
    .flatMap((field) =>
      (optionsByField[field.fieldname] || []).map((option) => ({
        id: `list-filter-flat-${field.fieldname}-${option.value}`,
        title: `${field.label}: ${option.label}`,
        translate: false,
        group,
        icon: 'list-filter',
        hideWhenEmpty: true,
        keywords: option.label,
        checked: filters.getValue(field) === option.value,
        perform: () => filters.apply(field, option.value),
      })),
    )
}

export function isFilterableField(field) {
  return (
    FILTERABLE_FIELDTYPES.includes(field.fieldtype) &&
    field.fieldname !== 'name'
  )
}

/** The quick filters' values for the flat rows, loaded once the palette first opens. */
export function useFlatFilterOptions(getQuick) {
  const options = ref({})
  watch(commandPaletteOpen, async (open) => {
    if (!open || Object.keys(options.value).length) return
    const fields = getQuick().filter(isFilterableField)
    const entries = await Promise.all(
      fields.map(async (field) => [
        field.fieldname,
        await commandFilterOptions(field),
      ]),
    )
    options.value = Object.fromEntries(entries)
  })
  return options
}
