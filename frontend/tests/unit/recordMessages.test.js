import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { effectScope, nextTick, reactive, ref } from 'vue'

const controller = reactive({ messages: [], loading: false })
const useMessages = vi.fn()
// the held chats resource: `data` is what get_held_chats answered
const held = reactive({
  data: null,
  error: null,
  loading: false,
  reload: vi.fn(),
})
const createResource = vi.fn(() => held)
vi.mock('@/composables/whatsapp', () => ({ whatsappEnabled: { value: true } }))
vi.mock('frappe-ui', () => ({ createResource }))

const recordMessages = await import('@/composables/recordMessages')
const { getRecipientName, getReplyRecipient, useRecordMessages } =
  recordMessages

const incoming = (to, fields) => ({ direction: 'Incoming', to, ...fields })
const outgoing = (to) => ({ direction: 'Outgoing', to })
const chats = (...names) => new Set(names)

beforeEach(() => {
  controller.messages = []
  controller.loading = false
  held.data = null
  held.loading = false
  held.reload.mockReset()
  createResource.mockClear()
  useMessages.mockReset().mockReturnValue(controller)
})

describe('getReplyRecipient', () => {
  it('replies into the chat of the latest message the record holds', () => {
    const messages = [incoming('PROFILE-A'), incoming('PROFILE-B')]
    expect(getReplyRecipient(messages, '+91981', chats('A', 'PROFILE-B'))).toBe(
      'PROFILE-B',
    )
  })

  it("counts the record's own sends: the conversation going on now", () => {
    const messages = [incoming('PROFILE-B'), outgoing('PROFILE-A')]
    const held = chats('PROFILE-A', 'PROFILE-B')
    expect(getReplyRecipient(messages, '', held)).toBe('PROFILE-A')
  })

  it('skips a chat that moved to another record or was let go', () => {
    const messages = [incoming('PROFILE-A'), incoming('MOVED')]
    expect(getReplyRecipient(messages, '+91981', chats('PROFILE-A'))).toBe(
      'PROFILE-A',
    )
    expect(getReplyRecipient([incoming('MOVED')], '+91981', chats())).toBe(
      '+91981',
    )
    expect(getReplyRecipient([incoming('MOVED')], '', chats())).toBe('')
  })

  it('skips reactions', () => {
    const messages = [
      incoming('PROFILE-A'),
      incoming('PROFILE-B', { reaction: '👍' }),
    ]
    const held = chats('PROFILE-A', 'PROFILE-B')
    expect(getReplyRecipient(messages, '', held)).toBe('PROFILE-A')
  })

  it('takes the mobile number when no held chat has a message', () => {
    expect(getReplyRecipient([], '+91981', chats())).toBe('+91981')
    expect(getReplyRecipient([], undefined, chats())).toBe('')
  })
})

describe('getRecipientName', () => {
  const people = { find: () => null }

  it('names the writer of the recipient chat', () => {
    const messages = [
      incoming('PROFILE-A', { sender_name: 'Asha' }),
      incoming('PROFILE-B', { sender_name: 'Priya' }),
    ]
    expect(getRecipientName(messages, 'PROFILE-A', people, 'Lead')).toBe('Asha')
  })

  it('names the record when no one wrote in that chat', () => {
    expect(
      getRecipientName([outgoing('PROFILE-A')], 'PROFILE-A', people, 'Lead'),
    ).toBe('Lead')
    expect(getRecipientName([], '+91981', people, 'Lead')).toBe('Lead')
  })
})

describe('useRecordMessages', () => {
  let scope
  afterEach(() => scope.stop())

  function start(doctype, doc) {
    scope = effectScope()
    const result = scope.run(() =>
      useRecordMessages(useMessages, doctype, 'REC-1', doc),
    )
    return { options: useMessages.mock.calls[0][0], ...result }
  }

  it("reads a deal's messages and those of its lead", () => {
    const { options } = start('CRM Deal', ref({ lead: 'LEAD-1' }))
    expect(options.references.value).toEqual([
      ['CRM Deal', 'REC-1'],
      ['CRM Lead', 'LEAD-1'],
    ])
  })

  it('asks which chats the record holds', () => {
    start('CRM Lead', ref({}))
    expect(createResource.mock.calls[0][0]).toMatchObject({
      url: 'crm.api.integrations.whatsapp.get_held_chats',
      method: 'GET',
    })
    expect(createResource.mock.calls[0][0].makeParams()).toEqual({
      doctype: 'CRM Lead',
      name: 'REC-1',
    })
    expect(held.reload).toHaveBeenCalledTimes(1)
  })

  it('replies to another writer whose chat the record holds', async () => {
    const { options, recipient } = start(
      'CRM Deal',
      ref({ name: 'REC-1', mobile_no: '+919812345678' }),
    )
    expect(options.to()).toBe('+919812345678')

    held.data = [{ name: 'PROFILE-2', phone_number: '+919800000002' }]
    controller.messages = [incoming('PROFILE-2')]
    await nextTick()

    expect(options.to()).toBe('PROFILE-2')
    expect(recipient.value).toBe('PROFILE-2')
  })

  it("keeps to the mobile number when the writer's chat is elsewhere", async () => {
    const { options } = start(
      'CRM Lead',
      ref({ name: 'REC-1', mobile_no: '+919812345678' }),
    )
    held.data = []
    controller.messages = [incoming('MOVED')]
    await nextTick()

    expect(options.to()).toBe('+919812345678')
  })

  it('has no recipient without a number or a held chat', async () => {
    const { options } = start('CRM Lead', ref({ name: 'REC-1' }))
    held.data = []
    controller.messages = [incoming('MOVED')]
    await nextTick()

    expect(options.to()).toBe('')
  })

  it('asks again when the latest message is in a chat it does not know', async () => {
    start('CRM Lead', ref({ name: 'REC-1' }))
    held.data = [{ name: 'PROFILE-A' }]
    controller.messages = [incoming('PROFILE-A')]
    await nextTick()
    expect(held.reload).toHaveBeenCalledTimes(1)

    controller.messages = [incoming('PROFILE-A'), incoming('NEW')]
    await nextTick()
    expect(held.reload).toHaveBeenCalledTimes(2)
  })

  it('asks again once a loaded record is saved, not on its first load', async () => {
    const doc = ref(null)
    start('CRM Lead', doc)
    doc.value = { name: 'REC-1', modified: '1', mobile_no: '+91981' }
    await nextTick()
    // an unsaved edit of the number is not asked about: the server still holds the old chats
    doc.value = { name: 'REC-1', modified: '1', mobile_no: '+91982' }
    await nextTick()
    expect(held.reload).toHaveBeenCalledTimes(1)

    doc.value = { name: 'REC-1', modified: '2', mobile_no: '+91982' }
    await nextTick()
    expect(held.reload).toHaveBeenCalledTimes(2)
  })

  it('runs a refresh asked mid-load after that load', async () => {
    const doc = ref({ name: 'REC-1', modified: '1' })
    start('CRM Lead', doc)
    held.loading = true
    doc.value = { name: 'REC-1', modified: '2' }
    await nextTick()
    expect(held.reload).toHaveBeenCalledTimes(1)

    held.loading = false
    await nextTick()
    expect(held.reload).toHaveBeenCalledTimes(2)
  })

  it('knows the recipient once the held chats answered', async () => {
    const { isRecipientKnown } = start('CRM Lead', ref({ name: 'REC-1' }))
    expect(isRecipientKnown.value).toBe(false)
    held.data = []
    await nextTick()
    expect(isRecipientKnown.value).toBe(true)
  })
})

describe('getWriterName', () => {
  const { getWriterName, getWriterPerson } = recordMessages
  const ravi = { full_name: 'Ravi Kulkarni', phones: ['+91 99300 44551'] }
  const people = {
    find: ({ phone }) => (phone.endsWith('44551') ? ravi : null),
  }
  const writer = (fields) => ({ direction: 'Incoming', to: 'P', ...fields })

  it("names the record's person whose number wrote", () => {
    const message = writer({
      sender_name: 'Ravi K',
      sender_phone: '+919930044551',
    })
    expect(getWriterPerson(message, people)).toBe(ravi)
    expect(getWriterName(message, people)).toBe('Ravi Kulkarni')
  })

  it('falls back to the WhatsApp name, then the number', () => {
    const named = writer({
      sender_name: 'Priya',
      sender_phone: '+919820012345',
    })
    expect(getWriterPerson(named, people)).toBeNull()
    expect(getWriterName(named, people)).toBe('Priya')
    expect(
      getWriterName(writer({ sender_phone: '+919820012345' }), people),
    ).toBe('+91 98200 12345')
  })

  it('names nothing on a message from an older server without the writer', () => {
    expect(getWriterPerson(writer({}), people)).toBeNull()
    expect(getWriterName(writer({}), people)).toBe('')
  })
})

describe('getWriterAvatar', () => {
  const { getWriterAvatar } = recordMessages
  const ravi = {
    full_name: 'Ravi Kulkarni',
    image: '/files/ravi.png',
    phones: ['+91 99300 44551'],
  }
  const people = {
    find: ({ phone }) => (phone.endsWith('44551') ? ravi : null),
  }
  const writer = (fields) => ({ direction: 'Incoming', to: 'P', ...fields })

  it("shows the record's person's photo and name", () => {
    const message = writer({
      sender_name: 'Ravi K',
      sender_phone: '+919930044551',
    })
    expect(getWriterAvatar(message, people)).toEqual({
      label: 'Ravi Kulkarni',
      image: '/files/ravi.png',
    })
  })

  it('uses the WhatsApp name, and nothing for a bare number', () => {
    const named = writer({
      sender_name: 'Priya',
      sender_phone: '+919820012345',
    })
    expect(getWriterAvatar(named, people)).toEqual({
      label: 'Priya',
      image: undefined,
    })
    const bare = writer({ sender_phone: '+919811122233' })
    expect(getWriterAvatar(bare, people)).toEqual({
      label: '',
      image: undefined,
    })
  })
})
