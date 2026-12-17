import { beforeEach, describe, expect, it, vi } from 'vitest'
import { nextTick, reactive, ref } from 'vue'

const resource = reactive({
  data: null,
  fetched: false,
  error: null,
  reload: vi.fn(),
  reset: vi.fn(),
})
const { call, toast, confirmChatMove } = vi.hoisted(() => ({
  call: vi.fn(),
  toast: { error: vi.fn(), success: vi.fn() },
  confirmChatMove: vi.fn(),
}))
vi.mock('frappe-ui', () => ({ call, toast, createResource: () => resource }))
vi.mock('@/utils/whatsappRecipient', () => ({ confirmChatMove }))

const { useChatElsewhere } = await import('@/composables/whatsappChatElsewhere')

const HOLDER = {
  doctype: 'CRM Deal',
  name: 'D1',
  title: 'Acme',
  count: 12,
  readable: true,
}

function open(number = 'mobile') {
  const onMoved = vi.fn()
  const chat = useChatElsewhere({
    doctype: 'CRM Lead',
    docname: 'L1',
    number: ref(number),
    onMoved,
  })
  return { chat, onMoved }
}

beforeEach(() => {
  vi.clearAllMocks()
  Object.assign(resource, { data: null, fetched: false, error: null })
})

describe('useChatElsewhere', () => {
  it('asks the server once there is a number, and waits for it before offering a composer', async () => {
    const { chat } = open('+91 98')
    expect(resource.reload).toHaveBeenCalled()
    expect(chat.checked.value).toBe(false)

    Object.assign(resource, { data: HOLDER, fetched: true })
    await nextTick()

    expect(chat.checked.value).toBe(true)
    expect(chat.holder.value).toEqual(HOLDER)
  })

  it('has nothing to check without a number', () => {
    const { chat } = open('')
    expect(resource.reload).not.toHaveBeenCalled()
    expect(chat.checked.value).toBe(true)
    expect(chat.holder.value).toBe(null)
  })

  it('names the holder, its link split out of the sentence', () => {
    resource.data = HOLDER
    const { chat } = open()
    expect(chat.holderText.value).toEqual([
      'This number is already in a chat on deal ',
      ', so its replies arrive there. Move the chat to this lead?',
    ])
  })

  it('moves the chat here once the user agrees, then reloads', async () => {
    resource.data = HOLDER
    const { chat, onMoved } = open()
    confirmChatMove.mockResolvedValue(true)
    call.mockResolvedValue(null)

    await chat.moveHere()

    expect(confirmChatMove).toHaveBeenCalledWith({
      text: [
        'The chat with this number is on deal ',
        ' (12 messages). It will move to this lead, and new replies will come here.',
      ],
      link: {
        to: expect.objectContaining({ hash: '#whatsapp' }),
        label: 'Acme',
      },
    })
    expect(call).toHaveBeenCalledWith(
      'crm.api.integrations.whatsapp.move_conversation_here',
      { doctype: 'CRM Lead', name: 'L1' },
    )
    expect(toast.success).toHaveBeenCalled()
    expect(onMoved).toHaveBeenCalled()
    expect(resource.reload).toHaveBeenCalledTimes(2)
  })

  it('leaves the chat where it is when the user backs out', async () => {
    const { chat, onMoved } = open()
    confirmChatMove.mockResolvedValue(false)

    await chat.moveHere()

    expect(call).not.toHaveBeenCalled()
    expect(onMoved).not.toHaveBeenCalled()
  })

  it("shows the server's refusal", async () => {
    const { chat, onMoved } = open()
    confirmChatMove.mockResolvedValue(true)
    call.mockRejectedValue({ messages: ['On a record you cannot open.'] })

    await chat.moveHere()

    expect(toast.error).toHaveBeenCalledWith('On a record you cannot open.')
    expect(onMoved).not.toHaveBeenCalled()
  })
})
