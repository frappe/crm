import { useDebounceFn } from '@vueuse/core'
import { call, createResource } from 'frappe-ui'
import { computed, reactive, ref, watch } from 'vue'
import { getSelectOptions } from './conditionPresets'

// CRM's status records are named by their title
const NAMED_BY_TITLE = ['CRM Deal Status', 'CRM Lead Status']
const titles = reactive({})
const asked = new Set()

/**
 * A condition value as a person reads it: a Link value's record title, such as
 * a user's full name, fetched once per value for the session; the value itself
 * until then, and for any other field.
 */
export function getValueTitle(field, value) {
  if (field?.fieldtype !== 'Link' || typeof value !== 'string' || !value)
    return value
  if (NAMED_BY_TITLE.includes(field.options)) return value
  const key = `${field.options}::${value}`
  if (!asked.has(key)) {
    asked.add(key)
    call('frappe.desk.search.get_link_title', {
      doctype: field.options,
      docname: value,
    })
      .then((title) => (titles[key] = title || value))
      .catch(() => {})
  }
  return titles[key] ?? value
}

function rememberTitle(doctype, value, title) {
  const key = `${doctype}::${value}`
  asked.add(key)
  titles[key] = title
}

/**
 * The values of the status field: a Select's options, or the first 50 records
 * of its Link, CRM's status records by position. One cached GET per doctype
 * for the page's life, however many fields are selected.
 */
export function useStatusValues(getField) {
  const field = computed(getField)
  return computed(() => {
    if (field.value?.fieldtype === 'Select')
      return getSelectOptions(field.value)
    if (field.value?.fieldtype !== 'Link') return []
    return getRecordNames(field.value.options).data || []
  })
}

const recordNames = {}
function getRecordNames(doctype) {
  recordNames[doctype] ??= createResource({
    url: 'frappe.client.get_list',
    method: 'GET',
    cache: ['customize-condition-values', doctype],
    params: {
      doctype,
      // a GET sends each param as text
      fields: JSON.stringify(['name']),
      order_by: NAMED_BY_TITLE.includes(doctype) ? 'position asc' : 'name asc',
      limit_page_length: 50,
    },
    transform: (rows) => rows.map((row) => row.name),
    auto: true,
  })
  return recordNames[doctype]
}

/**
 * Records of a doctype for a Link value, searched as the query changes: Combobox
 * options with the record's title as the label. `getKept` names values to keep
 * in the options so a picked value still shows its label.
 */
export function useLinkSearch(getDoctype, getKept = () => []) {
  const query = ref('')
  const found = ref([])
  const loading = ref(false)
  let lastRequest = 0

  const search = useDebounceFn(async () => {
    const doctype = getDoctype()
    if (!doctype) return
    const request = ++lastRequest
    loading.value = true
    try {
      const rows = await call('frappe.desk.search.search_link', {
        doctype,
        txt: query.value,
        page_length: 20,
      })
      if (request !== lastRequest) return
      found.value = rows.map((row) => {
        rememberTitle(doctype, row.value, row.label || row.value)
        return { label: row.label || row.value, value: row.value }
      })
    } finally {
      if (request === lastRequest) loading.value = false
    }
  }, 200)
  watch([query, getDoctype], search, { immediate: true })

  const options = computed(() => {
    const shown = new Set(found.value.map((option) => option.value))
    const kept = getKept()
      .filter((value) => value !== '' && !shown.has(value))
      .map((value) => ({
        label: String(
          getValueTitle({ fieldtype: 'Link', options: getDoctype() }, value),
        ),
        value,
      }))
    return [...kept, ...found.value]
  })
  return { query, options, loading }
}
