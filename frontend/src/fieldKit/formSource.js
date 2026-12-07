import { computed, reactive, toRef } from 'vue'
import { useDocument } from '@/data/document'
import { injectEnrichedFieldnames } from '@/data/enrichedFields'
import { useLinkTitles } from '@/data/linkTitles'

/**
 * Whose record a CRM form draws and where its events go (see `CrmFormLayout`):
 * `document` (`doc`, `fieldPropertyOverrides`, `lockedFields`, `fieldHtmlMap`),
 * `onChange` (with a grid cell's row), `onButton`, `onRowAdd`, `onRowRemove`,
 * `titles`, `record` (a saved record's address) and `enriched`. It is a
 * dialog's own values (`context`, or a layout preview), or a record's
 * (`useDocument`).
 */
export function useFormSource(props) {
  if (props.context || props.preview) return valuesSource(props)
  return recordSource(props)
}

function recordSource(props) {
  // the explicit docname is known before the record loads; `data.name` is empty until then
  const docname = props.docname || props.data?.name || ''
  const record = useDocument(props.doctype, docname)
  const { document, triggerOnChange, triggerButton } = record
  const titles = docname ? useLinkTitles(props.doctype, docname) : null
  return {
    document,
    titles: () => titles?.data,
    onChange: (fieldname, value, row) => triggerOnChange(fieldname, value, row),
    onButton: (field, row) =>
      typeof field.click === 'function'
        ? field.click(row || document.doc)
        : triggerButton(field.fieldname, row),
    onRowAdd: record.triggerOnRowAdd,
    onRowRemove: (removed, left) =>
      record.triggerOnRowRemove(
        new Set(removed.map((row) => row.name)),
        left,
        removed,
      ),
    record: docname ? { doctype: props.doctype, name: docname } : undefined,
    enriched: injectEnrichedFieldnames(props.doctype, docname),
  }
}

// a dialog's values with no record behind them: a change only sets the value
function valuesSource(props) {
  const document = reactive({
    doc: toRef(props, 'data'),
    fieldPropertyOverrides: computed(
      () => props.context?.fieldPropertyOverrides || {},
    ),
  })
  return {
    document,
    onChange: (fieldname, value, row) => {
      ;(row || document.doc)[fieldname] = value
    },
    onButton: (field, row) => field.click?.(row || document.doc),
  }
}
