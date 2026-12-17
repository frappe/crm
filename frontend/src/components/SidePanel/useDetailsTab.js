import { createResource, getCachedResource } from 'frappe-ui'
import { computed, nextTick } from 'vue'
import { useRoute, useRouter } from 'vue-router'

/**
 * The record page's Details tab, where a heavy side panel field (Table, Code,
 * JSON, HTML Editor) opens instead of editing in the narrow panel. `tab` is the
 * tab's name in the page's hash, such as `details`; with none, nothing opens there.
 */
export function useDetailsTab(doctype, tab) {
  const route = useRoute()
  const router = useRouter()
  const layout = getDetailsLayout(doctype, { auto: Boolean(tab) })
  const fieldnames = computed(() => new Set(layoutFieldnames(layout.data)))

  return {
    opens: (fieldname) => Boolean(tab) && fieldnames.value.has(fieldname),
    async open(field) {
      await router.replace({
        path: route.path,
        query: route.query,
        hash: `#${tab}`,
      })
      await nextTick()
      focusInTab(field.fieldname)
    },
  }
}

/**
 * The Details tab's layout: the cached resource the tab reads it from, which
 * fetches again with `auto`. `reuse`: the one the page already has, as it is.
 */
export function getDetailsLayout(doctype, { auto = true, reuse = false } = {}) {
  const cached = reuse && getCachedResource(['DataFields', doctype])
  return (
    cached ||
    createResource({
      url: 'crm.api.record.ui.get_fields_layout',
      method: 'GET',
      cache: ['DataFields', doctype],
      params: { doctype, type: 'Data Fields' },
      auto,
    })
  )
}

function layoutFieldnames(tabs = []) {
  return (tabs || []).flatMap((tab) =>
    (tab.sections || []).flatMap((section) =>
      (section.columns || []).flatMap((column) =>
        (column.fields || []).map((field) => field?.fieldname ?? field),
      ),
    ),
  )
}

// the tab draws its fields after its layout loads
function focusInTab(fieldname, tries = 10) {
  const selector = `[role="tabpanel"] [data-fieldname="${CSS.escape(fieldname)}"]`
  const cell = document.querySelector(selector)
  if (!cell) {
    if (tries) setTimeout(() => focusInTab(fieldname, tries - 1), 100)
    return
  }
  cell.scrollIntoView({ block: 'center' })
  cell
    .querySelector('input, textarea, button, [contenteditable="true"]')
    ?.focus()
}
