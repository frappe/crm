import LinkExistingDialog from '@/components/GenericRecord/LinkExistingDialog.vue'
import { useLinkedListCreate } from '@/data/linkedList'
import { showComponentDialog } from '@/utils/componentDialogs'
import { getDoctypeNoun } from '@/utils/doctypeRoutes'
import { call, toast } from 'frappe-ui'

/**
 * A linkedList's New where no tab or panel section draws the linked
 * doctype's create dialog, as from the command palette: the dialog shows
 * over the page, and the list reloads once it closes.
 */
export async function createLinkedRecord(doctype, linkedList) {
  const { create, dialog } = useLinkedListCreate(doctype, linkedList)
  await create()
  if (!dialog.show || !dialog.component) return
  showComponentDialog(dialog.component, {
    ...dialog.props,
    defaults: dialog.defaults,
    'onUpdate:modelValue': (open) => (dialog.show = open),
  })
}

/** Add existing: pick a record of `doctype` and point its `fieldname` at `value`. */
export function showLinkExisting({
  doctype,
  fieldname,
  value,
  label,
  onLinked,
}) {
  showComponentDialog(
    LinkExistingDialog,
    { doctype, fieldname, value, label, onLinked },
    { model: 'open' },
  )
}

/**
 * "Remove from <record>" on a linked contact's row: the user may edit the
 * contacts, and they link by a Link field (a child table has no one field to
 * clear). Empty where there is no Remove.
 */
export function getUnlinkLabel(linkedList, permissions, recordDoctype) {
  const { doctype, childDoctype } = linkedList
  if (doctype !== 'Contact' || childDoctype || !recordDoctype) return ''
  if (!permissions?.write) return ''
  return __('Remove from {0}', [getDoctypeNoun(recordDoctype).toLowerCase()])
}

/** Clear the record's link to this one, then reload the list. */
export async function unlinkRecord(linkedList, { doctype, fieldname }, name) {
  try {
    await call('frappe.client.set_value', {
      doctype,
      name,
      fieldname,
      value: '',
    })
  } catch (error) {
    toast.error(error.messages?.[0] || __('Could not remove {0}', [name]))
    return
  }
  toast.success(__('{0} removed', [name]))
  linkedList.resource.reload()
}
