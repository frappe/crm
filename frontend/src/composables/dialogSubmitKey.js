import { useShortcut } from '@/composables/useKeyboardShortcuts'
import { SHORTCUTS } from '@/utils/shortcuts'

const DIALOG_SELECTOR = '[role="dialog"], [role="alertdialog"]'
// frappe-ui's solid Button: its classes are the only mark it leaves on the page;
// a red one (Delete) is never pressed by a key, only by a click or its own Enter
const SOLID_BUTTON = /\bbg-surface-(gray-10|blue-6|green-7)\b/

/**
 * ⌘↵ (Ctrl+Enter) presses the primary button of the dialog on top, in a
 * field too, for every dialog: a CRM one (createDialog), a frappe-ui Dialog's
 * `actions` and a dialog that draws its own buttons. A dialog or an editor
 * that takes ⌘↵ itself (the record dialog, the composers, the create form)
 * keeps it: this runs only when nothing else took the key.
 */
export function useDialogSubmitKey() {
  useShortcut({
    shortcut: SHORTCUTS.submitDialog,
    whileTyping: true,
    inDialog: true,
    last: true,
    enabled: () => Boolean(getTopDialog()),
    action: () => getPrimaryButton(getTopDialog())?.click(),
  })
}

/** The open dialog drawn last, which is on top. */
export function getTopDialog(root = document) {
  const open = [...root.querySelectorAll(DIALOG_SELECTOR)].filter(
    (dialog) => dialog.dataset.state !== 'closed',
  )
  return open.at(-1) || null
}

/** A dialog's one enabled solid button that is not red, else null (none, or more than one). */
export function getPrimaryButton(dialog) {
  if (!dialog) return null
  const solid = [...dialog.querySelectorAll('button')].filter(
    (button) =>
      !button.disabled &&
      SOLID_BUTTON.test(button.className) &&
      button.closest(DIALOG_SELECTOR) === dialog,
  )
  return solid.length === 1 ? solid[0] : null
}
