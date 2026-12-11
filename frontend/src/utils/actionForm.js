import { shallowRef } from 'vue'

/** The open action forms, which ActionFormDialogs draws in GlobalModals. */
export const actionForms = shallowRef([])

const CLOSE_MS = 300
let count = 0

/**
 * Open an action's form (ActionFormDialog): a Fields Layout of
 * `form.doctype` with `values` filled. Submit calls `submit(values, fields)`
 * and the dialog stays open, with the values, until it resolves; `fields` is
 * the dialog's `page.fields`; `size` is the dialog's width. Resolves `{ result }` once `submit` resolved and
 * the dialog closed, or null when the user closed it.
 */
export function openActionForm({
  form,
  values = {},
  title = '',
  size = 'xl',
  submit,
}) {
  return new Promise((resolve) => {
    const entry = {
      key: `action-form-${++count}`,
      form,
      values,
      title,
      size,
      submit,
      resolve: (outcome) => {
        resolve(outcome)
        // after the dialog's close animation
        setTimeout(() => {
          actionForms.value = actionForms.value.filter((open) => open !== entry)
        }, CLOSE_MS)
      },
    }
    actionForms.value = [...actionForms.value, entry]
  })
}
