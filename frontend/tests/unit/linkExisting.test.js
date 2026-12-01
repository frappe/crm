// useLinkExisting, which the desktop header's Add existing and the phone tab's
// sheet share: it warns about a record linked elsewhere and sets the link.
const { call, toast } = vi.hoisted(() => ({
  call: vi.fn(),
  toast: { error: vi.fn(), success: vi.fn() },
}))
vi.mock('frappe-ui', () => ({ call, toast, createResource: vi.fn() }))
vi.mock('@/data/listScript', () => ({
  useListCreate: vi.fn(),
  useListScript: vi.fn(),
}))

import { useLinkExisting } from '@/data/linkedList'
import { beforeEach, describe, expect, it, vi } from 'vitest'

// the watcher's call, then its await, then the assignment
const flushPromises = () => new Promise((resolve) => setTimeout(resolve))

const target = { doctype: 'Contact', fieldname: 'company_name', value: 'Acme' }

beforeEach(() => {
  call.mockReset()
  toast.error.mockReset()
  toast.success.mockReset()
  globalThis.__ = (text, args = []) =>
    text.replace(/\{(\d)\}/g, (_, i) => args[i])
})

describe('useLinkExisting', () => {
  it('names the record a pick links to now, when that is another one', async () => {
    call.mockResolvedValue({ company_name: 'Globex' })
    const { picked, linkedElsewhere } = useLinkExisting(target)
    picked.value = 'Asha Menon'
    await flushPromises()
    expect(call).toHaveBeenCalledWith('frappe.client.get_value', {
      doctype: 'Contact',
      filters: 'Asha Menon',
      fieldname: 'company_name',
    })
    expect(linkedElsewhere.value).toBe('Globex')
  })

  it('is checking until it knows where a pick links, so Add waits', async () => {
    let answer
    call.mockReturnValue(new Promise((resolve) => (answer = resolve)))
    const { picked, checking, linkedElsewhere } = useLinkExisting(target)
    picked.value = 'Asha Menon'
    await flushPromises()
    expect(checking.value).toBe(true)
    answer({ company_name: 'Globex' })
    await flushPromises()
    expect(checking.value).toBe(false)
    expect(linkedElsewhere.value).toBe('Globex')

    picked.value = ''
    await flushPromises()
    expect(checking.value).toBe(false)
  })

  it('says nothing for a record linked to no one, or to this one', async () => {
    const { picked, linkedElsewhere } = useLinkExisting(target)
    call.mockResolvedValue({ company_name: 'Acme' })
    picked.value = 'Ravi Kulkarni'
    await flushPromises()
    expect(linkedElsewhere.value).toBe('')

    call.mockResolvedValue({ company_name: null })
    picked.value = 'Maya Kapoor'
    await flushPromises()
    expect(linkedElsewhere.value).toBe('')
  })

  it('sets the link field to this record', async () => {
    call.mockResolvedValue({})
    const { picked, link, linking } = useLinkExisting(target)
    picked.value = 'Asha Menon'
    await flushPromises()

    await expect(link()).resolves.toBe(true)
    expect(call).toHaveBeenLastCalledWith('frappe.client.set_value', {
      doctype: 'Contact',
      name: 'Asha Menon',
      fieldname: 'company_name',
      value: 'Acme',
    })
    expect(linking.value).toBe(false)
    expect(toast.success).toHaveBeenCalledWith('Asha Menon added')
  })

  it('stays open and says why when the link fails', async () => {
    const { picked, link } = useLinkExisting(target)
    call.mockResolvedValueOnce({})
    picked.value = 'Asha Menon'
    await flushPromises()
    call.mockRejectedValueOnce({ messages: ['Not permitted'] })

    await expect(link()).resolves.toBe(false)
    expect(toast.error).toHaveBeenCalledWith('Not permitted')
  })
})
