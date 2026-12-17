import { createDocument } from '@/composables/document'
import { landOn } from '@/fieldKit/landing'
import { isPhone } from '@/composables/phone'
import router from '@/router'
import { withHash } from '@/utils/activityHash'
import { usersStore } from '@/stores/users'
import { getDoctypeRoute } from '@/utils/doctypeRoutes'
import { renderFieldLayoutDialog } from '@/utils/renderFieldLayoutDialog'
import { getSessionUser } from '@/utils/session'
import { call, toast } from 'frappe-ui'
import { nextTick, watch } from 'vue'

/** The error `page.fields.setError` returns; a `beforeSave` throws it. */
export class FieldError extends Error {
  constructor(fieldname, message) {
    super(message)
    this.name = 'FieldError'
    this.fieldname = fieldname
  }
}

/**
 * The reads and commands of `page` on a CRM record: `context` is the record's
 * document (as `useDocument` keeps it) and `childDoctypes` maps a Table
 * fieldname to its child doctype. A new record in Quick Entry has no save,
 * reload or tabs, so those commands are null there. `report` takes a command's
 * problem, such as a URL `openUrl` refuses.
 */
export function createRecordHost(
  doctype,
  context,
  childDoctypes = {},
  report = () => {},
) {
  const isRecord = () =>
    Boolean(context.doc?.name && !context.doc.__newDocument)
  const fields = getFieldCommands(context)
  return {
    ...getSharedHost(doctype, report),
    doc: () => context.doc,
    isNew: () => !isRecord(),
    isDirty: () => Boolean(context.isDirty),
    rows: (table) => context.doc?.[table] || [],
    addRow: (table, values) =>
      addRow(context, doctype, table, childDoctypes[table], values),
    removeRow: (table, row) => removeRow(context, table, row),
    save: context.save ? () => context.save.submit() : null,
    reload: context.reload ? () => context.reload() : null,
    tabs: { activate: context.save ? activateTab : null },
    fields: { focus: fields.focus, setError: fields.setError },
    clearErrors: fields.clearErrors,
  }
}

/**
 * `page.fields` on a form drawn from `context` (a record's document, or an
 * action form's): `focus`, `setError`, and `clearErrors` for its caller.
 */
export function getFieldCommands(context) {
  const errors = new FieldErrors(context)
  return {
    focus: (fieldname) => focusField(context, fieldname),
    setError: (fieldname, message) => errors.set(fieldname, message),
    clearErrors: () => errors.clear(),
  }
}

/**
 * The reads and commands of `page` on a list or kanban board: `context` is
 * the view's script context, with `list` (its data and reload) and
 * `selection` (the selected rows' names, which the list page keeps there).
 */
export function createListHost(doctype, context, report = () => {}) {
  return {
    ...getSharedHost(doctype, report),
    selection: () => context.selection || [],
    reload: () => context.list?.reload?.(),
  }
}

// what `page` has on every view
function getSharedHost(doctype, report) {
  return {
    doctype: () => doctype,
    isPhone: () => isPhone.value,
    user: getUser,
    call: (method, args) => call(method, args),
    toast: {
      success: (text) => toast.success(text),
      error: (text) => toast.error(text),
      info: (text) => toast.info(text),
    },
    dialog: { confirm, form: (options) => renderFieldLayoutDialog(options) },
    open: (target, name) => router.push(getDoctypeRoute(target, name)),
    create: (target, defaults = {}) => createDocument(target, defaults),
    openUrl: (url) => openUrl(url, report),
  }
}

/** Errors `setError` shows under fields, kept as a field property; a change of the field clears its error. */
class FieldErrors {
  constructor(context) {
    this.context = context
    this.fieldnames = new Set()
  }

  set(fieldname, message) {
    const overrides = (this.context.fieldPropertyOverrides ||= {})
    overrides[fieldname] = { ...overrides[fieldname], error: message }
    this.fieldnames.add(fieldname)
    watch(
      () => this.context.doc?.[fieldname],
      () => this.remove(fieldname),
      { once: true },
    )
    return new FieldError(fieldname, message)
  }

  remove(fieldname) {
    const overrides = this.context.fieldPropertyOverrides?.[fieldname]
    if (overrides) delete overrides.error
    this.fieldnames.delete(fieldname)
  }

  clear() {
    for (const fieldname of this.fieldnames) this.remove(fieldname)
  }
}

function getUser() {
  const name = getSessionUser()
  const role = name ? usersStore().getUser(name)?.role : null
  return { name, roles: role ? [role] : [] }
}

// loaded on use: dialogs.jsx needs the app's JSX build
async function confirm({ title, message } = {}) {
  const { createDialog } = await import('@/utils/dialogs')
  return new Promise((resolve) => {
    createDialog({
      title: title || __('Confirm'),
      message,
      onClose: () => resolve(false),
      actions: [
        {
          label: __('Confirm'),
          variant: 'solid',
          onClick: ({ close }) => (resolve(true), close()),
        },
      ],
    })
  })
}

function addRow(context, doctype, table, childDoctype, values = {}) {
  const rows = (context.doc[table] ||= [])
  const row = {
    name: Math.random().toString(36).slice(2, 12),
    __islocal: true,
    idx: rows.length + 1,
    doctype: childDoctype,
    parentfield: table,
    parenttype: doctype,
    ...values,
  }
  rows.push(row)
  return rows[rows.length - 1]
}

function removeRow(context, table, row) {
  const rows = context.doc?.[table] || []
  context.doc[table] = rows.filter((r) => r !== row && r.name !== row?.name)
  context.doc[table].forEach((r, i) => (r.idx = i + 1))
}

// a script may open a URL from the record, so `javascript:` and the like never run
const URL_PROTOCOLS = ['http:', 'https:', 'mailto:', 'tel:']

function openUrl(url, report) {
  const protocol = getProtocol(url)
  if (!URL_PROTOCOLS.includes(protocol)) {
    report({
      path: 'page.openUrl',
      code: 'wrong_type',
      message: `opens only http, https, mailto and tel URLs; '${url}' was not opened`,
    })
    return
  }
  window.open(url, '_blank', 'noopener')
}

function getProtocol(url) {
  try {
    return new URL(url, window.location.origin).protocol
  } catch {
    return null
  }
}

function activateTab(name) {
  const route = router.currentRoute.value
  router.replace(withHash(route, `#${name}`))
}

// a form drawing the record lands on the field (its tab, then its cell); else any cell named so
async function focusField(context, fieldname) {
  if (await landOn(context, fieldname)) return
  await nextTick()
  const selector = `[data-fieldname="${CSS.escape(fieldname)}"]`
  const control = document.querySelector(
    `${selector} input, ${selector} textarea, ${selector} button`,
  )
  control?.focus()
}
