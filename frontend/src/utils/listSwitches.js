// A list.js `switches` item turns a set of filters on or off for the whole
// list: `{ name, label, icon?, filters, default?, tag? }`. Its filters go into
// the filters the server gets (list, kanban, count, export), never into the
// user's filters. While it is off, a record it would hide may show its `tag`
// (`{ label, fields, condition(row), onClick(row) }`) after the title.
// Documented in SCRIPTING.md.

/** The user settings key that keeps each switch's state, per doctype. */
export const SWITCHES_SETTING = 'crm_list_switches'

/** Whether a switch is on: the user's choice in `saved`, else its `default`. */
export function isSwitchOn(item, saved = {}) {
  return saved?.[item.name] ?? Boolean(item.default)
}

/** The switches a list script set that have a name and filters. */
export function getValidSwitches(switches = []) {
  return switches.filter((item) => {
    const isValid =
      item?.name && item.filters && typeof item.filters === 'object'
    if (!isValid)
      console.warn('CRM Script: a switch needs a name and filters.', item)
    return isValid
  })
}

/** The filters of the switches that are on, as one filter dict. */
export function getSwitchFilters(switches = [], saved = {}) {
  return Object.assign(
    {},
    ...switches
      .filter((item) => isSwitchOn(item, saved))
      .map((item) => item.filters),
  )
}

/** The title tags of the switches that are off. */
export function getSwitchTags(switches = [], saved = {}) {
  return switches
    .filter((item) => item.tag && !isSwitchOn(item, saved))
    .map((item) => item.tag)
}

/** The fields a row needs for its title tags. */
export function getTagFields(tags = []) {
  return [...new Set(tags.flatMap((tag) => tag.fields || []))]
}

/** The tags a record shows after its title. */
export function getRecordTags(tags = [], record = {}) {
  return tags.filter((tag) => tag.condition?.(record) ?? true)
}

/**
 * The switches as menu items with a switch. `set(name, value)` keeps the
 * choice; a palette calls `onClick` with no value, which flips it.
 */
export function getSwitchOptions(switches = [], saved = {}, set) {
  return switches.map((item) => {
    const isOn = isSwitchOn(item, saved)
    return {
      label: item.label || item.name,
      icon: item.icon,
      switch: true,
      switchValue: isOn,
      onClick: (value) =>
        set(item.name, typeof value === 'boolean' ? value : !isOn),
    }
  })
}
