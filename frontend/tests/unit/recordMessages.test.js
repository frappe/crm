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
// creation stamps are naive and in the browser's zone here, as dayjsLocal reads them on a site in that zone
vi.mock('frappe-ui', async () => {
  const { default: dayjs } = await import('dayjs')
  return { createResource, dayjsLocal: (value) => dayjs(value) }
})

const recordMessages = await import('@/composables/recordMessages')
const {
  findChatRow,
  getChatName,
  getChatRows,
  getChatWindow,
  getRecipientName,
  getReplyRecipient,
  useRecordMessages,
} = recordMessages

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

describe('getChatRows', () => {
  const priya = { name: 'PRIYA', phone_number: '+919820012345' }
  const rahul = { name: 'RAHUL', phone_number: '+919930044551' }

  it('has no rows with fewer than two held chats: the composer has no picker', () => {
    expect(getChatRows([incoming('PRIYA')], [priya], '+91981')).toEqual([])
    expect(getChatRows([], [], '+91981')).toEqual([])
  })

  it('lists the held chats newest first, the default on top', () => {
    const messages = [
      incoming('RAHUL', { creation: '2026-12-22 09:00:00' }),
      incoming('PRIYA', { creation: '2026-12-22 10:00:00' }),
      outgoing('RAHUL'),
      incoming('PRIYA', { reaction: '👍' }),
    ]
    const rows = getChatRows(messages, [priya, rahul], '+91 98200 12345')
    expect(rows.map((row) => row.to)).toEqual(['RAHUL', 'PRIYA'])
    expect(rows[0].to).toBe(
      getReplyRecipient(messages, '', chats('PRIYA', 'RAHUL')),
    )
    expect(rows[0].lastIncoming.creation).toBe('2026-12-22 09:00:00')
    expect(rows[1].phone).toBe('+919820012345')
  })

  it('keeps chats without messages last, in the order the server gave', () => {
    const third = { name: 'THIRD', phone_number: '+919800000003' }
    const rows = getChatRows([incoming('THIRD')], [priya, rahul, third], '')
    expect(rows.map((row) => row.to)).toEqual(['THIRD', 'PRIYA', 'RAHUL'])
    expect(rows[1].lastIncoming).toBeNull()
  })

  it("adds the record's mobile number when it is none of the chats", () => {
    const rows = getChatRows([], [priya, rahul], '98111 22233')
    expect(rows.at(-1)).toEqual({
      to: '98111 22233',
      phone: '98111 22233',
      lastIncoming: null,
      isMobile: true,
    })
  })

  it('leaves the mobile number out when a chat has it, with or without the country code', () => {
    expect(getChatRows([], [priya, rahul], '98200 12345')).toHaveLength(2)
    expect(getChatRows([], [priya, rahul], '')).toHaveLength(2)
  })
})

describe('findChatRow', () => {
  const rows = [
    { to: 'PRIYA', phone: '+919820012345' },
    { to: '9811122233', phone: '9811122233', isMobile: true },
  ]

  it('finds the row by chat, else by number', () => {
    expect(findChatRow(rows, 'PRIYA')).toBe(rows[0])
    expect(findChatRow(rows, '9811122233')).toBe(rows[1])
    expect(findChatRow(rows, '+91 98200 12345')).toBe(rows[0])
    expect(findChatRow(rows, 'OTHER')).toBeNull()
    expect(findChatRow([], '')).toBeNull()
  })
})

describe('getChatName', () => {
  const ravi = { full_name: 'Ravi Kulkarni' }
  const people = {
    find: ({ phone }) => (phone?.endsWith('44551') ? ravi : null),
  }

  it('names the writer, else the record person with the number, else the number', () => {
    const lastIncoming = incoming('P', { sender_name: 'Priya' })
    expect(getChatName({ lastIncoming, phone: '+91981' }, people)).toBe('Priya')
    expect(getChatName({ phone: '+919930044551' }, people)).toBe(
      'Ravi Kulkarni',
    )
    expect(getChatName({ phone: '+919820012345' }, people)).toBe(
      '+91 98200 12345',
    )
  })
})

describe('getChatWindow', () => {
  const at = (stamp) => new Date(stamp).valueOf()

  it('is open for 24 hours after the last incoming message, then closed', () => {
    const lastIncoming = incoming('P', { creation: '2026-12-22 10:00:00' })
    const open = getChatWindow(lastIncoming, at('2026-12-23T09:59:00'))
    expect(open.status).toBe('open')
    expect(open.expiresAt.valueOf()).toBe(at('2026-12-23T10:00:00'))
    expect(getChatWindow(lastIncoming, at('2026-12-23T10:00:01')).status).toBe(
      'closed',
    )
  })

  it('is unopened when the person never wrote', () => {
    expect(getChatWindow(null, Date.now())).toEqual({
      status: 'unopened',
      expiresAt: null,
    })
  })
})

describe('useRecordMessages To line', () => {
  let scope
  afterEach(() => {
    scope.stop()
    vi.useRealTimers()
  })

  const priya = { name: 'PRIYA', phone_number: '+919820012345' }
  const rahul = { name: 'RAHUL', phone_number: '+919930044551' }

  function start(doc = { name: 'REC-1', mobile_no: '+919820012345' }) {
    scope = effectScope()
    controller.setReplyTo = vi.fn()
    const result = scope.run(() =>
      useRecordMessages(useMessages, 'CRM Deal', 'REC-1', ref(doc)),
    )
    return { options: useMessages.mock.calls[0][0], ...result }
  }

  async function hold(messages) {
    held.data = [priya, rahul]
    controller.messages = messages
    await nextTick()
  }

  it('keeps the pick when someone else writes', async () => {
    const { options, chatRows, pickChat } = start()
    await hold([incoming('PRIYA'), incoming('RAHUL')])
    expect(chatRows.value.map((row) => row.to)).toEqual(['RAHUL', 'PRIYA'])
    expect(options.to()).toBe('RAHUL')

    pickChat('PRIYA')
    controller.messages = [...controller.messages, incoming('RAHUL')]
    await nextTick()
    expect(options.to()).toBe('PRIYA')
  })

  it("sends to the record's mobile number when picked", async () => {
    const { options, chatRows, pickChat } = start({
      name: 'REC-1',
      mobile_no: '+919811122233',
    })
    await hold([incoming('PRIYA'), incoming('RAHUL')])
    expect(chatRows.value.at(-1).isMobile).toBe(true)
    pickChat('+919811122233')
    expect(options.to()).toBe('+919811122233')
  })

  it('ignores a pick once the record holds fewer than two chats', async () => {
    const { options, pickChat } = start()
    await hold([incoming('PRIYA'), incoming('RAHUL')])
    pickChat('PRIYA')
    held.data = [rahul]
    await nextTick()
    expect(options.to()).toBe('RAHUL')
  })

  it("replying to a bubble sends to that bubble's chat", async () => {
    const { options, replyTo } = start()
    await hold([incoming('PRIYA'), incoming('RAHUL'), incoming('MOVED')])
    const message = controller.messages[0]
    replyTo(message)
    expect(controller.setReplyTo).toHaveBeenCalledWith(message)
    expect(options.to()).toBe('PRIYA')

    // a chat the record no longer holds is quoted but not picked
    replyTo(controller.messages[2])
    expect(options.to()).toBe('PRIYA')
  })

  it("follows the chosen person's own window and closes it on time", async () => {
    vi.useFakeTimers()
    vi.setSystemTime(new Date('2026-12-22T12:00:00'))
    const { chatWindow, pickChat } = start()
    await hold([
      incoming('PRIYA', { creation: '2026-12-20 10:00:00' }),
      incoming('RAHUL', { creation: '2026-12-22 11:00:00' }),
    ])
    expect(chatWindow.value.status).toBe('open')

    pickChat('PRIYA')
    await nextTick()
    expect(chatWindow.value.status).toBe('closed')

    pickChat('RAHUL')
    await nextTick()
    vi.advanceTimersByTime(23 * 3600 * 1000)
    await nextTick()
    expect(chatWindow.value.status).toBe('closed')
  })

  it('reads the clock afresh for a pick made later', async () => {
    vi.useFakeTimers()
    vi.setSystemTime(new Date('2026-12-22T12:00:00'))
    const { chatWindow, pickChat } = start()
    await hold([
      incoming('PRIYA', { creation: '2026-12-21 12:30:00' }),
      incoming('RAHUL', { creation: '2026-12-22 11:00:00' }),
    ])
    // an hour on, Priya's window has closed though no timer watched it
    vi.setSystemTime(new Date('2026-12-22T13:00:00'))
    pickChat('PRIYA')
    await nextTick()
    expect(chatWindow.value.status).toBe('closed')
  })

  it('keeps no pick from a reply while the record holds one chat', async () => {
    const { options, replyTo } = start()
    held.data = [priya]
    controller.messages = [incoming('PRIYA')]
    await nextTick()
    replyTo(controller.messages[0])

    // a second chat arrives: the newest chat leads, not the old reply
    held.data = [priya, rahul]
    controller.messages = [...controller.messages, incoming('RAHUL')]
    await nextTick()
    expect(options.to()).toBe('RAHUL')
  })

  it('has no window of its own without the To line', async () => {
    const { chatWindow } = start()
    held.data = [priya]
    controller.messages = [incoming('PRIYA')]
    await nextTick()
    expect(chatWindow.value).toBeNull()
  })
})
