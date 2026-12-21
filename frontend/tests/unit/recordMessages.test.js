import { beforeEach, describe, expect, it, vi } from 'vitest'
import { effectScope, nextTick, reactive, ref } from 'vue'

const controller = reactive({ messages: [] })
const useMessages = vi.hoisted(() => vi.fn())
vi.mock('@whatsapp/ui', () => ({ useMessages }))
vi.mock('@/composables/whatsapp', () => ({ whatsappEnabled: { value: true } }))

const { getReplyRecipient, useRecordMessages } = await import(
  '@/composables/recordMessages'
)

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
    effectScope().run(() => useRecordMessages(doctype, 'REC-1', doc))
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
