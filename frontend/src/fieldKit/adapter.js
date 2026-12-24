import { computed, provide, toValue, watch } from 'vue'
import { useRouter } from 'vue-router'
import {
  CommitKey,
  CreateRecordKey,
  LinkTitlesKey,
  RecordLinkKey,
  getFormatDefaults,
  setFormatDefaults,
} from '@framework/ui/FormLayout'
import * as fields from '@framework/ui/fields'
import {
  DocKey,
  FieldActionsKey,
  FieldErrorsKey,
  UpdateKey,
} from '@framework/ui/fields'
import { createDocument, showCreateDocumentModal } from '@/composables/document'
import { useFieldActions } from '@/composables/fieldActions'
import { hasCreatePermission } from '@/data/permission'
import { getDoctypeRoute } from '@/utils/doctypeRoutes'
import { requiredErrors } from './requiredErrors'
import { useRowEdits } from './rowEdits'
import './fieldTypes'

/**
 * Hands the field kit one CRM record: `document` as `useDocument` keeps it, its
 * link `titles`, the errors a script set and the required fields a failed save
 * found empty, quick entry for Create, CRM's record
 * pages and the Call action. A field's commit runs `onChange` (the record's
 * `triggerOnChange`, which sets the value, runs `fetch_from` and the scripts'
 * handlers) with the value it had before the edit, then `afterCommit`, where a
 * surface saves the way it saves. A grid cell's commit passes its row, and
 * runs even when the cell's old value looks the same: the kit's cells commit
 * only on a change. A row a Table's grid adds (`tableOf` gives a fieldname's
 * docfield) gets CRM's row fields before `onRowAdd`; the rows a delete took out
 * go to `onRowRemove` together. `fieldsOf` gives the doctype's docfields, whose labels a
 * Dynamic Link names its type field by. `formDoc` is the record for a `FormLayout`.
 */
export function provideFieldKit({
  document,
  titles,
  onChange,
  afterCommit,
  onRowAdd,
  onRowRemove,
  tableOf,
  fieldsOf,
}) {
  setDefaultCurrency()
  const doc = computed(() => document.doc || {})
  const isTable = (fieldname) => tableOf?.(fieldname)?.fieldtype === 'Table'
  const edits = useEdits(document, isTable)
  const rows = useRowEdits(document)

  provide(DocKey, doc)
  provide(UpdateKey, edits.update)
  provide(CommitKey, {
    pending: (fieldname, _value, address) =>
      address && withRow(address, (row) => rows.edit(row, fieldname)),
    // a child cell's cancel writes its row, not through UpdateKey
    discard: (fieldname, address) =>
      address
        ? withRow(address, (row) => rows.done(row, fieldname))
        : edits.discard(fieldname),
    commit: async (fieldname, value, row) => {
      if (row) return commitRow(fieldname, value, row)
      if (!edits.take(fieldname, value)) return
      await onChange(fieldname, value)
      rows.rememberAll()
      await afterCommit?.(fieldname, value)
    },
    rowChanged: (address, change) =>
      change === 'add' ? addRow(address) : removeRow(address),
  })
  provide(
    LinkTitlesKey,
    computed(() => toValue(titles) || {}),
  )
  // a script's message wins over the required mark of a failed save
  provide(
    FieldErrorsKey,
    computed(() => ({
      ...requiredErrors(document),
      ...scriptErrors(document.fieldPropertyOverrides),
    })),
  )
  // TODO: provide it always once CRM's frappe pin has FieldLabelKey
  if (fields.FieldLabelKey)
    provide(
      fields.FieldLabelKey,
      (fieldname) =>
        fieldsOf?.()?.find((field) => field.fieldname === fieldname)?.label,
    )
  provide(CreateRecordKey, quickEntry)
  provide(RecordLinkKey, useRecordPages())
  provide(FieldActionsKey, useFieldActions())

  // FormLayout writes each keystroke into the doc it draws, past UpdateKey; this doc sends
  // those writes through the same edits, so a commit still sees the value from before
  const formDoc = computed(() => writesThrough(doc.value, edits.update))

  function withRow(address, act) {
    const row = rows.find(address)
    if (row) act(row)
  }

  async function commitRow(fieldname, value, address) {
    const row = rows.find(address)
    if (!row) return
    // a pasted value lands after the new row's onRowAdd, whose defaults it overrides
    if (adding.has(row)) await adding.get(row)
    rows.take(row, fieldname)
    await onChange(fieldname, value, row)
    rows.rememberAll()
    await afterCommit?.(fieldname, value, row)
  }

  // a new row is a row as CRM makes one (see the scripts' addRow): saved as new, with a name
  // a script can key its row properties by
  const adding = new WeakMap()
  function addRow(address) {
    const row = isTable(address.parentfield) && rows.find(address)
    if (!row) return
    Object.assign(row, {
      name: row.name || Math.random().toString(36).slice(2, 12),
      __islocal: true,
      doctype: row.doctype || tableOf(address.parentfield).options,
      parentfield: address.parentfield,
      parenttype: doc.value.doctype,
    })
    rows.remember(row)
    // a failing script still reports itself; the row's commits go on after it
    const handled = Promise.resolve(onRowAdd?.(row))
    const settled = handled.finally(() => {
      adding.delete(row)
      rows.remember(row)
    })
    adding.set(
      row,
      settled.catch(() => {}),
    )
  }

  // the grid reports each removed row on its own; a script hears about one delete
  const removed = new Map()
  function removeRow(address) {
    const row = isTable(address.parentfield) && rows.find(address)
    if (!row) return
    if (!removed.size) queueMicrotask(reportRemoved)
    removed.set(address.parentfield, [
      ...(removed.get(address.parentfield) || []),
      row,
    ])
  }

  function reportRemoved() {
    for (const [parentfield, taken] of removed) {
      onRowRemove?.(taken, doc.value[parentfield] || [])
    }
    removed.clear()
  }

  return { doc, formDoc }
}

function writesThrough(target, update) {
  return new Proxy(target, {
    set(_, fieldname, value) {
      update(fieldname, value)
      return true
    },
  })
}

/**
 * The live edits of open fields. The kit writes each keystroke into the
 * document, so the value a field had before its first edit is kept here: a
 * commit puts it back for `onChange` to see the change, and a commit that
 * changed nothing is dropped.
 */
function useEdits(document, isTable) {
  const before = new Map()
  const restoring = new Set()
  // a reloaded record has no edits of the one before it
  watch(
    () => document.doc,
    () => {
      before.clear()
      restoring.clear()
    },
  )

  function update(fieldname, value) {
    // the server keeps a row's idx as sent, so a moved row is saved in its new place
    if (isTable(fieldname) && Array.isArray(value))
      value.forEach((row, index) => (row.idx = index + 1))
    if (restoring.delete(fieldname)) before.delete(fieldname)
    else if (!before.has(fieldname))
      before.set(fieldname, document.doc[fieldname])
    document.doc[fieldname] = value
  }

  // a cancel writes the opening value back next, which is not an edit
  function discard(fieldname) {
    restoring.add(fieldname)
  }

  /** Puts the value from before the edit back; false when the commit changed nothing. */
  function take(fieldname, value) {
    const old = before.has(fieldname)
      ? before.get(fieldname)
      : document.doc[fieldname]
    before.delete(fieldname)
    document.doc[fieldname] = old
    return !isSameValue(old, value)
  }

  return { update, discard, take }
}

/** Empty is empty, whether null, undefined or ''; lists compare by content. */
export function isSameValue(a, b) {
  const normal = (value) => (value === '' || value == null ? null : value)
  return JSON.stringify(normal(a)) === JSON.stringify(normal(b))
}

/** The messages `page.fields.setError` keeps on fields, by fieldname. */
export function scriptErrors(overrides = {}) {
  const errors = {}
  for (const [fieldname, properties] of Object.entries(overrides || {})) {
    if (properties?.error) errors[fieldname] = properties.error
  }
  return errors
}

/** Create in a Link opens CRM's quick entry; it resolves with the saved record, or null when closed. */
const quickEntry = {
  open: (doctype, { values }) =>
    new Promise((resolve) => {
      const close = (saved = null) => {
        stop()
        resolve(saved)
      }
      const stop = watch(showCreateDocumentModal, (open) => open || close())
      createDocument(doctype, values, null, (saved) => close(saved || null))
        // ERPNext's Item page stands in for a CRM Product, so no dialog opens
        .then(() => showCreateDocumentModal.value || close())
    }),
  useRight: (doctype) =>
    computed(() => {
      const target = toValue(doctype)
      return Boolean(target) && hasCreatePermission(target)
    }),
}

function useRecordPages() {
  const router = useRouter()
  return {
    href(doctype, name) {
      const route = getDoctypeRoute(doctype, name)
      return route ? router.resolve(route).href : null
    },
    open(doctype, name) {
      const route = getDoctypeRoute(doctype, name)
      if (route) router.push(route)
    },
  }
}

// a site without a default currency reads as USD, as CRM's lists format it
function setDefaultCurrency() {
  if (!getFormatDefaults().currency) setFormatDefaults({ currency: 'USD' })
}
