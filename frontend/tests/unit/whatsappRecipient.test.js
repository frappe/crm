import { describe, expect, it, vi } from 'vitest'

const dialogs = vi.hoisted(() => [])
vi.mock('@/utils/dialogs', async () => {
  const { reactive } = await import('vue')
  return {
    createDialog: (options) => {
      const dialog = reactive({ ...options, show: true })
      dialogs.push(dialog)
      return dialog
    },
  }
})

const { confirmChatMove, confirmRecipientChange, isRecipientChangeRefusal } =
  await import('@/utils/whatsappRecipient')

const MOVE = { exc_type: 'WhatsAppChatMoveError', messages: ['On deal Acme'] }
const CHANGE = {
  exc_type: 'WhatsAppRecipientChangeError',
  messages: ['Replies stop'],
}

function answer(label) {
  const dialog = dialogs.at(-1)
  const close = () => (dialog.show = false)
  dialog.actions.find((action) => action.label === label).onClick({ close })
  return dialog
}

describe('confirmRecipientChange', () => {
  it('asks to move the chat when the change takes one from another record', async () => {
    const confirmed = confirmRecipientChange(MOVE)
    const dialog = answer('Continue')
    expect(dialog.title).toBe('Move WhatsApp chat?')
    expect(dialog.html).toContain('On deal Acme')
    expect(await confirmed).toBe(true)
  })

  it('asks to change the recipient otherwise', async () => {
    const confirmed = confirmRecipientChange(CHANGE)
    const dialog = answer('Cancel')
    expect(dialog.title).toBe('Change WhatsApp recipient?')
    expect(await confirmed).toBe(false)
  })
})

describe('confirmChatMove', () => {
  it('asks before the WhatsApp tab moves a chat here', async () => {
    const confirmed = confirmChatMove({
      text: ['On deal ', ' (1 message).'],
      link: { to: '/crm/deals/D1#whatsapp', label: 'Acme' },
    })
    const dialog = answer('Move chat')
    expect(dialog.title).toBe('Move WhatsApp chat?')
    const [before, link, after] = dialog.message.children
    expect([before, after]).toEqual(['On deal ', ' (1 message).'])
    expect(link.props.to).toBe('/crm/deals/D1#whatsapp')
    expect(await confirmed).toBe(true)
  })

  it('closes when the user follows the link to the chat', async () => {
    const confirmed = confirmChatMove({
      text: ['On deal ', '.'],
      link: { to: '/crm/deals/D1#whatsapp', label: 'Acme' },
    })
    const dialog = dialogs.at(-1)
    dialog.message.children[1].props.onClick()
    expect(dialog.show).toBe(false)
    expect(await confirmed).toBe(false)
  })
})

describe('isRecipientChangeRefusal', () => {
  it('covers a move too', () => {
    expect(isRecipientChangeRefusal(MOVE)).toBe(true)
    expect(isRecipientChangeRefusal(CHANGE)).toBe(true)
    expect(isRecipientChangeRefusal({ exc_type: 'ValidationError' })).toBe(
      false,
    )
  })
})
