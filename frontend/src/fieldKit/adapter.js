import { computed, provide, toValue, watch } from 'vue'
import { useRouter } from 'vue-router'
import {
  CommitKey,
  CreateRecordKey,
  LinkTitlesKey,
  RecordLinkKey,
} from '@framework/ui/FormLayout'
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
import './fieldTypes'

/**
 * Hands the field kit one CRM record: `document` as `useDocument` keeps it, its
 * link `titles`, the errors a script set, quick entry for Create, CRM's record
 * pages and the Call action. A field's commit runs `onChange` (the record's
 * `triggerOnChange`, which sets the value, runs `fetch_from` and the scripts'
 * handlers) with the value it had before the edit, then `afterCommit`, where a
 * surface saves the way it saves. `formDoc` is the record for a `FormLayout`.
 */
export function provideFieldKit({ document, titles, onChange, afterCommit }) {
  const doc = computed(() => document.doc || {})
  const edits = useEdits(document)

  provide(DocKey, doc)
  provide(UpdateKey, edits.update)
  provide(CommitKey, {
    pending: () => {},
    // a child cell's cancel writes its row, not through UpdateKey
    discard: (fieldname, row) => row || edits.discard(fieldname),
    commit: async (fieldname, value, row) => {
      if (row) return commitRow(fieldname, value, row)
      if (!edits.take(fieldname, value)) return
      await onChange(fieldname, value)
      await afterCommit?.(fieldname, value)
    },
    // a row's add and remove reach the page scripts from the grid build on (frappe/crm#3812)
    rowChanged: () => {},
  })
  provide(
    LinkTitlesKey,
    computed(() => toValue(titles) || {}),
  )
  provide(
    FieldErrorsKey,
    computed(() => scriptErrors(document.fieldPropertyOverrides)),
  )
  provide(CreateRecordKey, quickEntry)
  provide(RecordLinkKey, useRecordPages())
  provide(FieldActionsKey, useFieldActions())

  // FormLayout writes each keystroke into the doc it draws, past UpdateKey; this doc sends
  // those writes through the same edits, so a commit still sees the value from before
  const formDoc = computed(() => writesThrough(doc.value, edits.update))

  // a grid cell's row is found by its address; the grid build wires its saves
  async function commitRow(fieldname, value, { parentfield, key }) {
    const row = (doc.value[parentfield] || []).find(
      (r) => (r.name ?? r.__row_id) === key,
    )
    if (!row) return
    await onChange(fieldname, value, row)
    await afterCommit?.(fieldname, value, row)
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
function useEdits(document) {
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
