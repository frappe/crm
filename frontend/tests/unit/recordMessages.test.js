import { beforeEach, describe, expect, it, vi } from 'vitest'
import { effectScope, nextTick, reactive, ref } from 'vue'

const controller = reactive({ messages: [] })
const useMessages = vi.fn()
vi.mock('@/composables/whatsapp', () => ({ whatsappEnabled: { value: true } }))

const recordMessages = await import('@/composables/recordMessages')
const { getReplyRecipient, useRecordMessages } = recordMessages

const incoming = (to) => ({ direction: 'Incoming', to })
const outgoing = (to) => ({ direction: 'Outgoing', to })

beforeEach(() => {
  controller.messages = []
  useMessages.mockReset().mockReturnValue(controller)
})

describe('getReplyRecipient', () => {
  it('replies to the mobile number when the record has one', () => {
    const messages = [incoming('PROFILE-A'), incoming('PROFILE-B')]
    expect(getReplyRecipient(messages, '+919812345678')).toBe('+919812345678')
  })

  it('replies to whoever wrote last when the record has no mobile number', () => {
    const messages = [incoming('PROFILE-A'), incoming('PROFILE-B')]
    expect(getReplyRecipient(messages, '')).toBe('PROFILE-B')
  })

  it("skips the record's own sends to find the writer", () => {
    const messages = [incoming('PROFILE-A'), outgoing('PROFILE-B')]
    expect(getReplyRecipient(messages, '')).toBe('PROFILE-A')
  })

  it('takes the mobile number when no one wrote', () => {
    expect(getReplyRecipient([outgoing('PROFILE-A')], '+91981')).toBe('+91981')
    expect(getReplyRecipient([], undefined)).toBe('')
  })
})

describe('useRecordMessages', () => {
  function start(doctype, doc) {
    effectScope().run(() =>
      useRecordMessages(useMessages, doctype, 'REC-1', doc),
    )
    return useMessages.mock.calls[0][0]
  }

  it("reads a deal's messages and those of its lead", () => {
    const options = start('CRM Deal', ref({ lead: 'LEAD-1' }))
    expect(options.references.value).toEqual([
      ['CRM Deal', 'REC-1'],
      ['CRM Lead', 'LEAD-1'],
    ])
  })

  it('keeps to the mobile number when someone else wrote', async () => {
    const options = start('CRM Lead', ref({ mobile_no: '+919812345678' }))
    expect(options.references.value).toEqual([['CRM Lead', 'REC-1']])
    expect(options.to()).toBe('+919812345678')

    controller.messages = [incoming('PROFILE-A')]
    await nextTick()

    expect(options.to()).toBe('+919812345678')
  })

  it('has a recipient without a mobile number once someone wrote', async () => {
    const options = start('CRM Lead', ref({}))
    expect(options.to()).toBe('')

    controller.messages = [incoming('PROFILE-A')]
    await nextTick()

    expect(options.to()).toBe('PROFILE-A')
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
