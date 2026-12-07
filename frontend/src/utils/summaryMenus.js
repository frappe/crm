// The summary's menus, as frappe-ui Dropdown options (CRM's DropdownSheet draws
// the same options in a bottom sheet on a phone, and the palette as commands).

import {
  DATE_UNITS,
  DEFAULT_DATE_UNIT,
  getGroupFields,
  getValueFields,
  getValueLabel,
  isDateField,
  MAX_VALUES,
  VALUE_FUNCTIONS,
} from '@/utils/summaryView'

/** "+": a function, then the number field it adds up; values shown already are left out. */
export function getAddValueMenu(fields, setup, add) {
  const values = setup?.values || []
  if (values.length >= MAX_VALUES) return []
  const isShown = (fn, fieldname) =>
    values.some((v) => v.function === fn && v.fieldname === fieldname)
  return VALUE_FUNCTIONS.map((fn) => ({
    label: __(fn.label),
    submenu: getValueFields(fields)
      .filter((field) => !isShown(fn.value, field.fieldname))
      .map((field) => ({
        label: __(field.label),
        onClick: () => add({ function: fn.value, fieldname: field.fieldname }),
      })),
  })).filter((option) => option.submenu.length)
}

/** A value's own menu: its function, its field, and Remove. */
export function getValueMenu(fields, value, { change, remove }) {
  const functions = VALUE_FUNCTIONS.map((fn) => ({
    label: getValueLabel({ ...value, function: fn.value }, fields),
    selected: fn.value === value.function,
    onClick: () => change({ ...value, function: fn.value }),
  }))
  const field = {
    label: __('Field'),
    icon: 'lucide-hash',
    submenu: getValueFields(fields).map((one) => ({
      label: __(one.label),
      selected: one.fieldname === value.fieldname,
      onClick: () => change({ ...value, fieldname: one.fieldname }),
    })),
  }
  return [
    { group: __('Function'), hideLabel: true, options: functions },
    { group: __('Field'), hideLabel: true, options: [field] },
    {
      group: __('Remove'),
      hideLabel: true,
      options: [
        {
          label: __('Remove value'),
          icon: 'lucide-trash-2',
          theme: 'red',
          onClick: remove,
        },
      ],
    },
  ]
}

/** The grouping's menu: fields, then date fields, each with a submenu of units. */
export function getGroupMenu(fields, group = {}, set) {
  const all = getGroupFields(fields)
  const option = (field) => ({
    label: __(field.label),
    selected: field.fieldname === group.fieldname,
    onClick: () => set(field.fieldname, null),
  })
  const dateOption = (field) => ({
    label: __(field.label),
    selected: field.fieldname === group.fieldname,
    submenu: getDateUnitMenu(
      field.fieldname === group.fieldname ? group.date_unit : null,
      (unit) => set(field.fieldname, unit),
    ),
  })
  return [
    {
      group: __('Fields'),
      hideLabel: true,
      options: all.filter((f) => !isDateField(f)).map(option),
    },
    {
      group: __('Dates'),
      options: all.filter(isDateField).map(dateOption),
    },
  ].filter((one) => one.options.length)
}

/** A date field's units, Month by default. */
export function getDateUnitMenu(dateUnit, set) {
  const current = dateUnit || DEFAULT_DATE_UNIT
  return DATE_UNITS.map((unit) => ({
    label: __(unit.label),
    selected: unit.value === current,
    onClick: () => set(unit.value),
  }))
}
