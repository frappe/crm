import { getConditionKinds } from './conditionPresets'
import { getMoreRows } from './moreProperties'
import { getTypeSettings } from './typeSettings'

/**
 * The "All properties" dialog's groups for `field`, in order, each
 * `{ key, title, rows }`; a group with no row is left out. Rows are
 * getMoreRows' (by their `group`) plus the panel's own: Label (`text`), the
 * type's setting rows as one `settings` row (`labels`, one per row it draws),
 * the three `condition` rows (`condition` is the kind), Default, Help text
 * and the read-only Field name (`static`). `keys` are the properties a row
 * writes, for its changed dot; `key` alone when it writes one.
 */
export function getPropertyGroups(field, part = {}) {
  const more = getMoreRows(field, part)
  const moreIn = (group) => more.filter((row) => row.group === group)
  const [type, ...general] = splitType(moreIn('general'))
  return [
    group('general', __('General'), [
      { key: 'label', label: __('Label'), kind: 'text', placeholder: '' },
      type,
      getSettingsRow(field),
      ...general,
      { key: 'default', label: __('Default'), kind: 'text' },
      {
        key: 'description',
        label: __('Help text'),
        kind: 'text',
        placeholder: __('Add help text'),
      },
      { key: 'fieldname', label: __('Field name'), kind: 'static', keys: [] },
    ]),
    group('value', __('Value'), moreIn('value')),
    group('conditions', __('Conditions'), getConditionRows()),
    group('lists', __('Lists and search'), moreIn('lists')),
    group('print', __('Print'), moreIn('print')),
    group('permissions', __('Permissions'), moreIn('permissions')),
  ].filter((one) => one.rows.length)
}

const group = (key, title, rows) => ({ key, title, rows: rows.filter(Boolean) })

// Type leads the group's More rows; null when the field cannot change type
function splitType(rows) {
  const type = rows.find((row) => row.key === 'fieldtype') ?? null
  return [type, ...rows.filter((row) => row !== type)]
}

// a new Select's and a new Link's rows are FieldSettingRows' own
function getSettingsRow(field) {
  let labels = getTypeSettings(field).map((row) => row.label)
  if (field.is_new && field.fieldtype === 'Select')
    labels = [__('Options'), __('Starts empty')]
  if (field.is_new && field.fieldtype === 'Link') labels = [__('Links to')]
  if (!labels.length) return null
  const keys = getTypeSettings(field).map((row) => row.key)
  return { key: 'settings', kind: 'settings', labels, keys }
}

function getConditionRows() {
  return getConditionKinds().map((kind) => ({
    key: kind.key,
    label: kind.title,
    kind: 'condition',
    condition: kind,
    keys: [kind.textKey, kind.switchKey].filter(Boolean),
  }))
}

/** `groups` with only the rows whose label holds `query` (any case); a group left empty goes. */
export function filterGroups(groups, query) {
  const text = query.trim().toLowerCase()
  if (!text) return groups
  const matches = (row) =>
    (row.labels ?? [row.label]).some((label) =>
      label.toLowerCase().includes(text),
    )
  return groups
    .map((one) => ({ ...one, rows: one.rows.filter(matches) }))
    .filter((one) => one.rows.length)
}

/** Whether a row writes a property in `changes` (useLayoutEditor's fieldChanges for its field). */
export function isRowChanged(row, changes = {}) {
  return (row.keys ?? [row.key]).some((key) => key in changes)
}
