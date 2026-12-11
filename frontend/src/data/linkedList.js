import { useListCreate, useListScript } from '@/data/listScript'
import { getPagedListFetcher } from '@/utils/genericListView'
import { call, createResource, frappeRequest, toast } from 'frappe-ui'
import { computed, reactive, ref, watch } from 'vue'

/**
 * The linked lists of one record page visit, by tab: each lists the records of
 * `doctype` that link to `value` (see getLinkFilters) through
 * crm.api.list_view.get_list_view, and its total is the tab's count badge.
 * `fields` adds fields the view's columns may lack. A new visit loads them again.
 */
export function useLinkedLists() {
  const lists = new Map()

  function getLinkedList(linkedList, value) {
    const { doctype, childDoctype, fieldname, fields } = linkedList
    const key = JSON.stringify([
      doctype,
      childDoctype,
      fieldname,
      value,
      fields,
    ])
    if (!lists.has(key)) lists.set(key, createLinkedList(linkedList, value))
    return lists.get(key)
  }

  /** Reload every linked list loaded so far; returns their promises. */
  function reloadLinkedLists() {
    return [...lists.values()].map((list) => list.resource.reload())
  }

  return { getLinkedList, reloadLinkedLists }
}

/**
 * get_list_view's filters for the records that link to `value`: through
 * their Link field `fieldname`, or, with `childDoctype`, through a row of
 * that child table whose `fieldname` holds it.
 */
export function getLinkFilters({ fieldname, childDoctype }, value) {
  if (!childDoctype) return { filters: { [fieldname]: value } }
  return {
    filters: {},
    child_filter: { doctype: childDoctype, fieldname, value },
  }
}

/**
 * The values a New record starts from: the link to `value` (a child table
 * link has none of its own), with the tab's `defaults` over it, an object or
 * a function (it may be async) that returns one.
 */
export async function getNewValues(
  { fieldname, childDoctype, defaults },
  value,
) {
  const link = childDoctype ? {} : { [fieldname]: value }
  const extra = typeof defaults === 'function' ? await defaults() : defaults
  return { ...link, ...extra }
}

/**
 * A linkedList tab's Create: the linked doctype's list scripts run the first
 * time the tab opens in this visit, and their `create` gets getNewValues as
 * its defaults; else Quick Entry. The list reloads after a create.
 */
export function useLinkedListCreate(doctype, linkedList) {
  const reload = () => linkedList.resource.reload()
  linkedList.script ??= useListScript(
    doctype,
    reactive({ data: computed(() => linkedList.resource.data), reload }),
  )
  const script = linkedList.script
  const { create, dialog } = useListCreate(doctype, script, reload)
  // a script's dialog may have created a record when it closes
  watch(
    () => dialog.show,
    (show) => show || reload(),
  )

  async function createLinked() {
    const done = await create(await linkedList.getNewValues())
    if (typeof script.create === 'function' || done?.ownRun) reload()
  }

  return { create: createLinked, dialog }
}

/**
 * Add existing: point a record of `target.doctype` that exists at this one, by
 * setting its `target.fieldname` to `target.value`. `linkedElsewhere` names
 * the record the picked one links to now, when that is another one, so the
 * dialog can say it moves; `checking` is true until that is known.
 * `link()` resolves true once linked.
 */
export function useLinkExisting(target) {
  const picked = ref('')
  const linkedElsewhere = ref('')
  const checking = ref(false)
  const linking = ref(false)

  watch(picked, async (name) => {
    linkedElsewhere.value = ''
    checking.value = Boolean(name)
    if (!name) return
    const current = await call('frappe.client.get_value', {
      doctype: target.doctype,
      filters: name,
      fieldname: target.fieldname,
    }).catch(() => null)
    // a later pick may have replaced this one while the call ran
    if (picked.value !== name) return
    checking.value = false
    const linkedTo = current?.[target.fieldname]
    linkedElsewhere.value =
      linkedTo && linkedTo !== target.value ? linkedTo : ''
  })

  async function link() {
    linking.value = true
    try {
      await call('frappe.client.set_value', {
        doctype: target.doctype,
        name: picked.value,
        fieldname: target.fieldname,
        value: target.value,
      })
    } catch (error) {
      toast.error(
        error.messages?.[0] || __('Could not add {0}', [picked.value]),
      )
      return false
    } finally {
      linking.value = false
    }
    toast.success(__('{0} added', [picked.value]))
    return true
  }

  return { picked, linkedElsewhere, checking, linking, link }
}

function createLinkedList(linkedList, value) {
  const { doctype, fields } = linkedList
  const list = reactive({ pageLength: 20 })
  list.resource = createResource({
    url: 'crm.api.list_view.get_list_view',
    resourceFetcher: getPagedListFetcher(frappeRequest),
    makeParams: () => ({
      doctype,
      ...getLinkFilters(linkedList, value),
      page_length: list.pageLength,
      ...(fields?.length && { fields }),
    }),
    auto: true,
  })
  list.loadMore = () => {
    list.pageLength += 20
    list.resource.reload()
  }
  list.getNewValues = () => getNewValues(linkedList, value)
  return list
}
