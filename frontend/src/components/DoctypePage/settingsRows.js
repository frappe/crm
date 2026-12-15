// What a Settings view needs to draw each row, apart from its markup: the
// field picker's fields, a row's lock reason, whether it is read-only, the
// keys this site changed (and their reset), the refused row, and a row's
// value as text. The view reads this; the draft (settingsDraft.js) holds edits.
import { getMeta } from '@/stores/meta'
import { noValueFieldTypes } from '@/utils/model'
import { toast } from 'frappe-ui'
import { computed, ref } from 'vue'
import { getMessage } from './settingsDraft'
import {
  formatSetting,
  getRefusedRowKey,
  getRowProperties,
} from './settingsCatalogue'

/**
 * @param {string} doctype
 * @param {import('vue').Ref<object|null>} page get_doctype_page's answer
 * @param {object} draft the page's settings draft
 */
export function useSettingsRows(doctype, page, draft) {
  const { doctypeMeta } = getMeta(doctype)

  /** The doctype's fields that hold a value, for the field pickers. */
  const fields = computed(() =>
    (doctypeMeta.value?.fields || [])
      .filter((field) => !noValueFieldTypes.includes(field.fieldtype))
      .map((field) => ({
        label: field.label ? __(field.label) : field.fieldname,
        value: field.fieldname,
        fieldtype: field.fieldtype,
      })),
  )

  function getFieldLabel(fieldname) {
    return fields.value.find((field) => field.value === fieldname)?.label || ''
  }

  // a locked row reads its value from the draft too, so undo shows in it
  const shownPage = computed(() => ({
    ...page.value,
    settings: { ...page.value.settings, ...draft.changes.value },
  }))

  /** The row's value as text, for a read-only row. */
  function getValueText(row) {
    return formatSetting(row, shownPage.value, getFieldLabel)
  }

  const isAutoincrement = computed(
    () =>
      page.value.standing === 'standard' &&
      page.value.settings.autoname === 'autoincrement',
  )

  /** Why the row cannot change, or ''. A core doctype's header says it once. */
  function getLock(row) {
    if (page.value.standing === 'core') return ''
    if (row.fixed) return __('Set when the DocType is made')
    if (row.key === 'naming' && isAutoincrement.value)
      return __('Autoincrement names cannot change')
    const locked = getRowProperties(row).find((key) => page.value.locked?.[key])
    return locked ? page.value.locked[locked] : ''
  }

  function isReadOnly(row) {
    return (
      page.value.standing === 'core' ||
      !page.value.can_change_settings ||
      Boolean(getLock(row))
    )
  }

  /** The row's properties a Property Setter of this site sets. */
  function getChanged(row) {
    return getRowProperties(row).filter((key) =>
      page.value.changed?.includes(key),
    )
  }

  const resetting = ref(null)
  async function reset(row) {
    resetting.value = row.key
    try {
      await draft.reset(getChanged(row))
    } catch (error) {
      toast.error(getMessage(error))
    } finally {
      resetting.value = null
    }
  }

  /** The key of the row a refused save names, or ''. */
  const refusedRow = computed(() =>
    draft.refusal.value ? getRefusedRowKey(draft.refusal.value) : '',
  )

  return {
    fields,
    getValueText,
    getLock,
    isReadOnly,
    getChanged,
    reset,
    resetting,
    refusedRow,
  }
}
