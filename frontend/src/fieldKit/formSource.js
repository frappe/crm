import { computed, inject, provide, reactive, toRef } from 'vue'
import { ParentDocKey } from '@framework/ui/fields'
import { useDocument } from '@/data/document'
import { injectEnrichedFieldnames } from '@/data/enrichedFields'
import { useLinkTitles } from '@/data/linkTitles'
import { rowOverrides } from './formLayout'

/**
 * Whose record a CRM form draws and where its events go (see `CrmFormLayout`):
 * `document` (`doc`, `fieldPropertyOverrides`, `lockedFields`, `fieldHtmlMap`),
 * `onChange`, `onButton`, `gridEvents`, `titles`, `record` (a saved record's
 * address), `enriched`, and a row's `parent` and `readOnly`. It is a grid row's
 * (the grid's events and its column overrides), a dialog's own
 * values (`context`, or a layout preview), or a record's (`useDocument`).
 */
export function useFormSource(props) {
  if (props.isGridRow) return gridRowSource(props)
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
    onChange: (fieldname, value) => triggerOnChange(fieldname, value),
    onButton: (field) =>
      typeof field.click === 'function'
        ? field.click(document.doc)
        : triggerButton(field.fieldname),
    gridEvents: {
      onChange: triggerOnChange,
      onButton: triggerButton,
      onRowAdd: record.triggerOnRowAdd,
      onRowRemove: record.triggerOnRowRemove,
      overrides: computed(() => document.fieldPropertyOverrides || {}),
    },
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
  const set = (fieldname, value, row) => {
    ;(row || document.doc)[fieldname] = value
  }
  return {
    document,
    onChange: set,
    onButton: (field) => field.click?.(document.doc),
    gridEvents: noGridEvents(set, document),
  }
}

// a row of CRM's grid: its events and script properties come from the grid
function gridRowSource(props) {
  const parentDoc = inject('parentDoc', null)
  const parentfield = inject('parentFieldname', '')
  const overrides = inject('fieldPropertyOverrides', null)
  const gridReadOnly = inject('gridReadOnly', null)
  const triggerOnChange = inject('triggerOnChange', () => {})
  const triggerButton = inject('triggerButton', () => {})
  provide(ParentDocKey, parentDoc)

  const document = reactive({
    doc: toRef(props, 'data'),
    fieldPropertyOverrides: computed(() =>
      rowOverrides(overrides?.value, parentfield, props.data?.name),
    ),
  })
  return {
    document,
    onChange: (fieldname, value) =>
      triggerOnChange(fieldname, value, document.doc),
    onButton: (field) =>
      typeof field.click === 'function'
        ? field.click(document.doc)
        : triggerButton(field.fieldname, document.doc),
    parent: parentDoc,
    readOnly: () => Boolean(gridReadOnly?.value),
    gridEvents: noGridEvents(() => {}, document),
  }
}

function noGridEvents(onChange, document) {
  return {
    onChange,
    onButton: () => {},
    onRowAdd: () => {},
    onRowRemove: () => {},
    overrides: computed(() => document.fieldPropertyOverrides || {}),
  }
}
