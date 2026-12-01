import { useListCreate, useListScript } from '@/data/listScript'
import { createResource } from 'frappe-ui'
import { computed, reactive, watch } from 'vue'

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

  /** Reload every linked list loaded so far; returns their promises. */
  function reloadLinkedLists() {
    return [...lists.values()].map((list) => list.resource.reload())
  }

  return { getLinkedList, reloadLinkedLists }
}

/**
 * A linkedList tab's Create: the linked doctype's list scripts run the first
 * time the tab opens in this visit, and their `create` gets the link to this
 * record as its default; else Quick Entry. The list reloads after a create.
 */
export function useLinkedListCreate({ doctype, fieldname, value }, linkedList) {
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
    await create({ [fieldname]: value })
    if (typeof script.create === 'function') reload()
  }

  return { create: createLinked, dialog }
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
