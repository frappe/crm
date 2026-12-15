import { h } from 'vue'

/**
 * The last crumb's menu: the doctype's parts, then "Table rows" (one per
 * table), then "Reset <part> to default". On a standard doctype each part's
 * row says at the right whether this site changed it ("Changed") or it is
 * the app's ("Default"), from get_layout_parts (`layoutParts`); with no
 * answer yet the lane stays empty.
 */
export function getPartOptions({
  groups,
  currentKey,
  partTitle,
  standing,
  layoutParts,
  openPart,
  resetPart,
}) {
  const getLane = (part) =>
    standing === 'standard' && layoutParts
      ? isPartChanged(part, layoutParts)
        ? __('Changed')
        : __('Default')
      : ''
  const option = (part) => ({
    label: part.label,
    icon: part.icon,
    selected: part.key === currentKey,
    onClick: () => openPart(part.key),
    slots: { suffix: () => quiet(getLane(part)) },
  })
  const tables = groups.find((group) => group.group === __('Table rows'))
  const own = groups.filter((group) => group !== tables)
  return [
    {
      group: 'parts',
      hideLabel: true,
      options: own.flatMap((group) => group.parts).map(option),
    },
    tables && { group: tables.group, options: tables.parts.map(option) },
    {
      group: 'reset',
      hideLabel: true,
      options: [
        {
          label: __('Reset {0} to default', [partTitle]),
          icon: 'lucide-rotate-ccw',
          onClick: resetPart,
        },
      ],
    },
  ].filter(Boolean)
}

/** Whether this site changed a part's layout, by get_layout_parts' `changed` and its tables'. */
export function isPartChanged(part, layoutParts) {
  if (part.type !== 'Grid Row')
    return (layoutParts.changed || []).includes(part.type)
  return (layoutParts.tables || []).some(
    (table) => table.doctype === part.doctype && table.changed,
  )
}

const quiet = (text) =>
  text && h('span', { class: 'ml-4 text-base text-ink-gray-5' }, text)
