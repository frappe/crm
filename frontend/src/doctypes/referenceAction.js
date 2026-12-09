/**
 * A Task's or Note's header action, Open Deal or Open Lead: the record it
 * belongs to. Hidden while it belongs to none.
 */
export function getReferenceAction() {
  return {
    label: (page) =>
      __('Open {0}', [(page.doc.reference_doctype || '').replace('CRM ', '')]),
    icon: 'lucide-arrow-up-right',
    hidden: (page) =>
      !(page.doc.reference_doctype && page.doc.reference_docname),
    run: (page) =>
      page.open(page.doc.reference_doctype, page.doc.reference_docname),
  }
}
