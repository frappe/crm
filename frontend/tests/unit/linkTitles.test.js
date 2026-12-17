import { beforeEach, describe, expect, it, vi } from 'vitest'
import { createApp, defineComponent, h } from 'vue'

const { call } = vi.hoisted(() => ({ call: vi.fn() }))
vi.mock('frappe-ui', () => ({
  createResource: vi.fn((options) => ({ options })),
  call,
}))
const flushPromises = () => new Promise((resolve) => setTimeout(resolve))

import { createResource } from 'frappe-ui'
import {
  getLinkTitle,
  getRecordTitle,
  prefetchLinkTitles,
  resetRecordTitles,
  setRecordTitles,
  shareLinkTitles,
  useLinkTitles,
} from '@/data/linkTitles'

beforeEach(() => {
  resetRecordTitles()
  call.mockReset()
})

describe('getLinkTitle', () => {
  const titles = { 'CRM Lead::CRM-LEAD-2026-00112': 'Barry Miles' }

  it("shows a Link value's record title", () => {
    const field = { fieldtype: 'Link', fieldname: 'lead', options: 'CRM Lead' }
    expect(getLinkTitle(titles, field, { lead: 'CRM-LEAD-2026-00112' })).toBe(
      'Barry Miles',
    )
  })

  it('reads the doctype of a Dynamic Link from its options field', () => {
    const field = {
      fieldtype: 'Dynamic Link',
      fieldname: 'reference_name',
      options: 'reference_doctype',
    }
    const doc = {
      reference_doctype: 'CRM Lead',
      reference_name: 'CRM-LEAD-2026-00112',
    }
    expect(getLinkTitle(titles, field, doc)).toBe('Barry Miles')
  })

  it('falls back to the name when the doctype shows no titles', () => {
    const field = {
      fieldtype: 'Link',
      fieldname: 'territory',
      options: 'CRM Territory',
    }
    expect(getLinkTitle(titles, field, { territory: 'USA' })).toBe('USA')
    expect(getLinkTitle(undefined, field, { territory: 'USA' })).toBe('USA')
  })
})

describe('link titles a record page shares', () => {
  // a page that shares a record's titles, with children that each ask for titles
  function mountPage(asks) {
    const used = []
    const Child = defineComponent({
      props: ['doctype', 'name'],
      setup(props) {
        used.push(useLinkTitles(props.doctype, props.name))
        return () => null
      },
    })
    const app = createApp({
      setup() {
        shareLinkTitles('FCRM Note', 'n1')
        return () => asks.map(([doctype, name]) => h(Child, { doctype, name }))
      },
    })
    app.mount(document.createElement('div'))
    app.unmount()
    return used
  }

  it('makes one request for the side panel and the Details form', () => {
    createResource.mockClear()
    const [panel, form] = mountPage([
      ['FCRM Note', 'n1'],
      ['FCRM Note', 'n1'],
    ])
    expect(createResource).toHaveBeenCalledTimes(1)
    expect(form).toBe(panel)
  })

  it("asks again for another record's titles", () => {
    createResource.mockClear()
    mountPage([
      ['FCRM Note', 'n1'],
      ['CRM Deal', 'd1'],
    ])
    expect(createResource).toHaveBeenCalledTimes(2)
  })

  it('makes no request while nothing under the page asks', () => {
    createResource.mockClear()
    mountPage([])
    expect(createResource).not.toHaveBeenCalled()
  })
})

describe('getRecordTitle', () => {
  it("fetches a record's title once and returns it when it arrives", async () => {
    call.mockResolvedValue('Jane Doe')

    expect(getRecordTitle('User', 'a1b2c3d4e5')).toBe('')
    await flushPromises()
    expect(getRecordTitle('User', 'a1b2c3d4e5')).toBe('Jane Doe')
    expect(call).toHaveBeenCalledTimes(1)
    expect(call).toHaveBeenCalledWith('frappe.desk.search.get_link_title', {
      doctype: 'User',
      docname: 'a1b2c3d4e5',
    })
  })

  it('asks nothing for @me', () => {
    expect(getRecordTitle('User', '@me')).toBe('')
    expect(call).not.toHaveBeenCalled()
  })

  it('gives no title for a value that is its own title or not a record', async () => {
    call.mockImplementation((_, { docname }) => Promise.resolve(docname))

    getRecordTitle('User', 'Jane Doe')
    await flushPromises()
    expect(getRecordTitle('User', 'Jane Doe')).toBe('')
  })
})

describe('prefetchLinkTitles', () => {
  it('fetches only values that name a record', () => {
    call.mockResolvedValue('')
    const field = { fieldtype: 'Link', options: 'User' }

    prefetchLinkTitles([
      { field, operator: 'equals', value: 'u-equals' },
      { field, operator: 'not equals', value: 'u-not-equals' },
      { field, operator: 'equals', value: '@me' },
      { field, operator: 'in', value: ['u-in'] },
      { field, operator: 'like', value: '%u-like%' },
      { field, operator: 'is', value: 'set' },
    ])

    const fetched = call.mock.calls.map(([, { docname }]) => docname)
    expect(fetched).toEqual(['u-equals', 'u-not-equals'])
  })
})

describe('setRecordTitles', () => {
  it('gives known titles without a request', () => {
    setRecordTitles('User', {
      p1q2r3s4t5: 'Mary Major',
      Administrator: 'Administrator',
    })

    expect(getRecordTitle('User', 'p1q2r3s4t5')).toBe('Mary Major')
    expect(getRecordTitle('User', 'Administrator')).toBe('')
    expect(call).not.toHaveBeenCalled()
  })
})
