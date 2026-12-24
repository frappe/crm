import { createResource } from 'frappe-ui'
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
  // the same cached resource the Details tab reads its layout from; made only with
  // a tab, as one that never loads would leave the Details tab empty
  const layout = tab
    ? createResource({
        url: 'crm.fcrm.doctype.crm_fields_layout.crm_fields_layout.get_fields_layout',
        cache: ['DataFields', doctype],
        params: { doctype, type: 'Data Fields' },
        auto: true,
      })
    : null
  const fieldnames = computed(() => new Set(layoutFieldnames(layout?.data)))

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
