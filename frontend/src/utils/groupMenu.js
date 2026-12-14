// A Group by group's menu, for its ⋯ button and its right-click: select the
// group's shown rows, create a record in the group, filter by its value, fold.

/** The filter that keeps only a group's records, or drops them. */
export function getGroupFilter(value, keep) {
  if (value) return keep ? value : ['!=', value]
  return ['is', keep ? 'not set' : 'set']
}

/**
 * The menu's option groups. `group` has `group` (shown), `value` (stored) and
 * `rows`; `selected` is how many of its rows are selected.
 */
export function getGroupMenu({
  group,
  selected,
  collapsed,
  doctype,
  canCreate,
  actions,
}) {
  const count = group.rows.length
  const allSelected = count > 0 && selected === count
  const label = group.value ? group.group : __('Empty')
  return [
    {
      group: '',
      hideLabel: true,
      options: [
        count && {
          label: allSelected
            ? __('Deselect {0}', [count])
            : __('Select {0}', [count]),
          icon: 'lucide-square-check',
          onClick: actions.toggleSelection,
        },
        canCreate && {
          label: __('New {0}', [__(doctype)]),
          icon: 'lucide-plus',
          onClick: actions.create,
        },
      ].filter(Boolean),
    },
    {
      group: '',
      hideLabel: true,
      options: [
        {
          label: __('Show only {0}', [label]),
          icon: 'lucide-filter',
          onClick: () => actions.filter(true),
        },
        {
          label: __('Hide {0}', [label]),
          icon: 'lucide-eye-off',
          onClick: () => actions.filter(false),
        },
      ],
    },
    {
      group: '',
      hideLabel: true,
      options: [
        {
          label: collapsed ? __('Expand') : __('Collapse'),
          icon: collapsed
            ? 'lucide-chevrons-up-down'
            : 'lucide-chevrons-down-up',
          onClick: actions.toggleCollapse,
        },
        {
          label: __('Collapse others'),
          icon: 'lucide-fold-vertical',
          onClick: actions.collapseOthers,
        },
        {
          label: __('Expand all'),
          icon: 'lucide-unfold-vertical',
          onClick: actions.expandAll,
        },
      ],
    },
  ].filter((section) => section.options.length)
}
