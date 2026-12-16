import { afterMenuCloses } from '@/components/GenericRecord/customize/menuFocus'
import { getDoctypeNoun } from '@/utils/doctypeRoutes'
import { dialog, toast } from 'frappe-ui'
import { deleteCustomField, getFieldUsage } from './layoutStore'
import { keyHint } from './menuItems'
import { isSiteField } from './moreProperties'

/**
 * "Delete field…", last in a saved site field's menus (isSiteField): it asks,
 * then deletes the field for everyone at once (crm.api.customize.delete_custom_field).
 * Disabled, with the reason at its end, when Frappe would refuse; null for an
 * app's own fields and for a field made here, which Save has not made yet.
 */
export function getDeleteFieldItem(editor, fieldname) {
  const field = editor.state.fields[fieldname]
  if (!field || !isSiteField(field) || field.is_new) return null
  return {
    label: __('Delete field…'),
    icon: 'lucide-trash-2',
    theme: field.can_delete ? 'red' : undefined,
    disabled: !field.can_delete,
    slots: field.can_delete ? undefined : keyHint(field.cannot_delete_reason),
    onClick: () => afterMenuCloses(() => confirmDelete(editor, fieldname)),
  }
}

async function confirmDelete(editor, fieldname) {
  const usage = await getFieldUsage(editor.part, fieldname)
  if (!usage.can_delete) return toast.error(usage.cannot_delete_reason)
  const noun = getDoctypeNoun(editor.part.doctype)
  dialog.danger({
    title: __('Delete {0}?', [usage.label]),
    message: [
      __('It leaves every layout of {0}, for everyone.', [noun]),
      editor.isDesign &&
        __("Design takes it out of the DocType, and out of the app's code."),
      getValuesSentence(usage.records_with_value, noun),
      editor.isDirty.value && __('Your other changes stay as they are.'),
    ]
      .filter(Boolean)
      .join(' '),
    confirmLabel: __('Delete field'),
    onConfirm: async () => {
      await deleteCustomField(editor.part, fieldname)
      editor.forgetField(fieldname)
      toast.success(__('{0} deleted', [usage.label]))
    },
  })
}

export function getValuesSentence(count, noun) {
  if (!count) return __('No {0} record has a value in it.', [noun])
  return count === 1
    ? __('1 {0} record has a value: it stays in the database, hidden.', [noun])
    : __(
        '{0} {1} records have a value: the values stay in the database, hidden.',
        [count, noun],
      )
}
