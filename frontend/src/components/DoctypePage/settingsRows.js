// What a Settings view needs to draw its rows, apart from their markup: the
// groups the doctype has, the line of facts, the field pickers' fields, each
// row's note (Reset, or why it cannot change, in words), whether its control
// is disabled, the refused row and the next record's name. The view reads
// this; the draft (settingsDraft.js) holds the edits.
import { getMeta } from '@/stores/meta'
import { noValueFieldTypes } from '@/utils/model'
import { toast } from 'frappe-ui'
import { computed, ref, shallowRef, watchEffect } from 'vue'
import { getMessage } from './settingsDraft'
import { getNextName, getLatestName, isCounted } from './nextName'
import {
  getFacts,
  getGroups,
  getRefusedRowKey,
  getRowProperties,
} from './settingsCatalogue'

// the reason get_doctype_page gives a setting only the app's code changes
const IN_CODE = "Changes only in the app's code"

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
  const getFieldLabel = (fieldname) =>
    fields.value.find((field) => field.value === fieldname)?.label || ''

  const groups = computed(() =>
    page.value
      ? getGroups(page.value.kind, {
          design: page.value.mode === 'Design',
          keys: Object.keys(page.value.settings),
        })
      : [],
  )
  const facts = computed(() => getFacts(page.value, fields.value.length))

  /** Why nothing here can change (a core doctype, a standard Single), or ''. */
  const frozen = computed(() =>
    page.value.can_change_settings
      ? ''
      : Object.values(page.value.locked || {})[0] || '',
  )

  const isAutoincrement = computed(
    () =>
      page.value.standing === 'standard' &&
      page.value.settings.autoname === 'autoincrement',
  )

  /** Why the row cannot change, or ''. A frozen page says it once, above. */
  function getLock(row) {
    if (frozen.value) return ''
    if (row.key === 'naming' && isAutoincrement.value)
      return __('Autoincrement names cannot change')
    const locked = getRowProperties(row).find((key) => page.value.locked?.[key])
    return locked ? page.value.locked[locked] : ''
  }

  /** The words in a locked row's note lane. */
  function getLockNote(row) {
    if (getLock(row) !== IN_CODE) return __('Cannot change')
    return __('Needs developer mode')
  }

  /** Whether a locked row's note is "Edit in Design →": a row only Design changes, open to this user. */
  function hasDesignLink(row) {
    return getRowProperties(row).some(
      (key) => page.value.design_only?.[key] === 'Edit in Design',
    )
  }

  function isDisabled(row) {
    return Boolean(frozen.value || getLock(row))
  }

  /** The row's properties a Property Setter of this site sets. */
  function getChanged(row) {
    if (frozen.value) return []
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

  const autoname = computed(() => draft.get('autoname'))
  const latest = shallowRef(null)
  watchEffect(() => {
    if (!latest.value && isCounted(autoname.value))
      latest.value = getLatestName(doctype)
  })
  /** What the naming rule gives the next record, best effort. */
  const nextName = computed(() =>
    getNextName({
      autoname: autoname.value,
      series: getSeries(doctypeMeta.value),
      latest: latest.value?.data,
      getFieldLabel,
    }),
  )

  return {
    groups,
    facts,
    frozen,
    fields,
    getLock,
    getLockNote,
    hasDesignLink,
    isDisabled,
    getChanged,
    reset,
    resetting,
    refusedRow,
    nextName,
  }
}

// the naming_series field's default, else its first option
function getSeries(meta) {
  const field = meta?.fields?.find((one) => one.fieldname === 'naming_series')
  return field?.default || field?.options?.split('\n')[0] || ''
}
