import { createDialog } from '@/utils/dialogs'
import { h, watch } from 'vue'
import { RouterLink } from 'vue-router'

// The server refuses to move a WhatsApp chat onto or off a lead or deal
// (crm/api/whatsapp_number_change.py) until the request carries this.
export const CONFIRM_RECIPIENT_CHANGE = { confirm_whatsapp_recipient_change: 1 }

const MOVE_REFUSAL = 'WhatsAppChatMoveError'
const MESSAGE_CLASSES =
  'text-p-base text-ink-gray-7 [&_a]:font-medium [&_a]:text-ink-gray-8 [&_a:hover]:underline'

export function isRecipientChangeRefusal(error) {
  return [MOVE_REFUSAL, 'WhatsAppRecipientChangeError'].includes(
    error?.exc_type,
  )
}

export function confirmRecipientChange(error) {
  // frappe-ui drops the server's title, so it is chosen by the exception
  const title =
    error.exc_type === MOVE_REFUSAL
      ? __('Move WhatsApp chat?')
      : __('Change WhatsApp recipient?')
  // the server escapes what it puts in the message and links the record that has
  // the chat; frappe strips classes from message HTML, so the link is styled here
  const html = `<p class="${MESSAGE_CLASSES}">${error.messages?.[0] ?? ''}</p>`
  return ask(title, () => ({ html }), __('Continue'))
}

/** `text` is the warning split around `link`, the record that has the chat. */
export function confirmChatMove({ text, link }) {
  return ask(
    __('Move WhatsApp chat?'),
    (close) => ({
      message: h('span', [
        text[0],
        h(
          RouterLink,
          {
            to: link.to,
            class: 'font-medium text-ink-gray-8 hover:underline',
            onClick: close,
          },
          () => link.label,
        ),
        text[1],
      ]),
    }),
    __('Move chat'),
  )
}

/**
 * Runs `request`, and if the server refuses because it would move a WhatsApp
 * conversation, asks the user and runs it again with their confirmation.
 * Resolves to undefined when the user backs out.
 *
 * @param {(extraParams?: object) => Promise<any>} request
 */
export async function withRecipientConfirmation(request) {
  try {
    return await request()
  } catch (error) {
    if (!isRecipientChangeRefusal(error)) throw error
    if (!(await confirmRecipientChange(error))) return
    return request(CONFIRM_RECIPIENT_CHANGE)
  }
}

function ask(title, body, confirmLabel) {
  return new Promise((resolve) => {
    let confirmed = false
    const dialog = createDialog({
      title,
      ...body(() => (dialog.show = false)),
      actions: [
        {
          label: __('Cancel'),
          onClick: ({ close }) => close(),
        },
        {
          label: confirmLabel,
          variant: 'solid',
          theme: 'red',
          onClick: ({ close }) => {
            confirmed = true
            close()
          },
        },
      ],
    })
    const stop = watch(
      () => dialog.show,
      (show) => {
        if (show) return
        stop()
        resolve(confirmed)
      },
    )
  })
}
