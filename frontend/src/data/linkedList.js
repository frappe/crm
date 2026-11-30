import { createResource } from 'frappe-ui'
import { reactive } from 'vue'

/**
 * The linked lists of one record page visit, by tab: each lists the records of
 * `doctype` whose `fieldname` holds `value` through crm.api.list_view.get_list_view,
 * and its total is the tab's count badge. A new visit loads them again.
 */
export function useLinkedLists() {
  const lists = new Map()

  function getLinkedList({ doctype, fieldname }, value) {
    const key = JSON.stringify([doctype, fieldname, value])
    if (!lists.has(key))
      lists.set(key, createLinkedList(doctype, fieldname, value))
    return lists.get(key)
  }

  return { getLinkedList }
}

function createLinkedList(doctype, fieldname, value) {
  const list = reactive({ pageLength: 20 })
  list.resource = createResource({
    url: 'crm.api.list_view.get_list_view',
    makeParams: () => ({
      doctype,
      filters: { [fieldname]: value },
      page_length: list.pageLength,
    }),
    auto: true,
  })
  list.loadMore = () => {
    list.pageLength += 20
    list.resource.reload()
  }
  return list
}
