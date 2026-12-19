import { beforeEach, describe, expect, it, vi } from 'vitest'

const call = vi.fn()
const fetchLayout = vi.fn()

vi.mock('frappe-ui', () => ({
  call: (...args) => call(...args),
  createResource: () => ({ fetch: (...args) => fetchLayout(...args) }),
}))

const { createLeadFields, getCreatedFieldnames, withMoreDetails } =
  await import('@/components/FlowSetup/leadFields')

const section = (name, label, fields) => ({
  name,
  label,
  tab: 'tab_1',
  columns: [{ name: `${name}_column`, label: '', fields }],
})

describe('lead fields made by setup pieces', () => {
  beforeEach(() => {
    call.mockReset()
    fetchLayout.mockReset()
  })

  it('adds a "More details" section when the layout has none', () => {
    const sections = [section('details', 'Details', ['organization'])]
    const result = withMoreDetails(sections, ['new-1'])
    expect(sections).toHaveLength(1)
    expect(result.sections.at(-1)).toMatchObject({
      label: 'More details',
      tab: 'tab_1',
      columns: [{ fields: ['new-1'] }],
    })
  })

  it('appends to an existing "More details" section', () => {
    const sections = [section('more', 'More details', ['custom_a'])]
    const { sections: next, sectionName } = withMoreDetails(sections, ['new-1'])
    expect(sectionName).toBe('more')
    expect(next[0].columns[0].fields).toEqual(['custom_a', 'new-1'])
  })

  it('reads each fieldname where its key was', () => {
    const saved = [
      section('more', 'More details', ['custom_a', 'custom_board']),
    ]
    expect(getCreatedFieldnames(saved, 'more', ['new-1'])).toEqual({
      'new-1': 'custom_board',
    })
    expect(() => getCreatedFieldnames([], 'more', ['new-1'])).toThrow()
  })

  it('makes the fields through Customize and returns their fieldnames', async () => {
    fetchLayout.mockResolvedValue({
      tabs: [{ name: 'tab_1' }],
      sections: [section('more', 'More details', [])],
    })
    call.mockResolvedValue({
      sections: [section('more', 'More details', ['custom_board'])],
    })
    const fields = [{ key: 'new-1', label: 'Board', fieldtype: 'Data' }]
    expect(await createLeadFields(fields)).toEqual({ 'new-1': 'custom_board' })
    expect(fetchLayout).toHaveBeenCalledWith({
      doctype: 'CRM Lead',
      part: 'Details',
    })
    expect(call).toHaveBeenCalledWith(
      'crm.api.customize.save_form_layout',
      expect.objectContaining({ new_fields: fields, part: 'Details' }),
    )
  })

  it('calls nothing without new fields', async () => {
    expect(await createLeadFields([])).toEqual({})
    expect(call).not.toHaveBeenCalled()
  })
})
