import { beforeEach, describe, expect, it, vi } from 'vitest'

const call = vi.fn(() => Promise.resolve({}))

vi.mock('frappe-ui', () => ({
  call: (...args) => call(...args),
  createResource: vi.fn(() => ({ reload: vi.fn() })),
}))
vi.mock('@/data/quickEntryLayout', () => ({ reloadFieldsLayouts: vi.fn() }))

const { resetLayout, saveLayout } = await import(
  '@/components/CustomizeDialog/layoutStore'
)

const rowPart = {
  type: 'Grid Row',
  doctype: 'CRM Products',
  parentDoctype: 'CRM Deal',
}
const detailsPart = { type: 'Details', doctype: 'CRM Deal' }

describe('layoutStore', () => {
  beforeEach(() => call.mockClear())

  it('saves and resets a row part with the record doctype it belongs to', async () => {
    await saveLayout(rowPart, { sections: [], tabs: [] })
    await resetLayout(rowPart)
    expect(call.mock.calls[0][1]).toMatchObject({
      doctype: 'CRM Products',
      part: 'Grid Row',
      parent_doctype: 'CRM Deal',
    })
    expect(call.mock.calls[1]).toEqual([
      'crm.api.customize.reset_form_layout',
      { doctype: 'CRM Products', part: 'Grid Row', parent_doctype: 'CRM Deal' },
    ])
  })

  it('sends no parent doctype for a part of the record itself', async () => {
    await resetLayout(detailsPart)
    expect(call.mock.calls[0][1]).toEqual({
      doctype: 'CRM Deal',
      part: 'Details',
    })
  })
})
