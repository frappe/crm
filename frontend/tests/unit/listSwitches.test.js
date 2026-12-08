import {
  getRecordTags,
  getSwitchFilters,
  getSwitchOptions,
  getSwitchTags,
  getTagFields,
  getValidSwitches,
  isSwitchOn,
} from '@/utils/listSwitches'

// the Leads page's switch, as crm_lead/list.js declares it
const converted = {
  name: 'hide_converted',
  label: 'Hide converted leads',
  filters: { converted: 0 },
  default: true,
  tag: {
    label: 'Converted',
    fields: ['converted'],
    condition: (row) => Boolean(row.converted),
  },
}
const mine = { name: 'mine', label: 'Only mine', filters: { owner: '@me' } }

describe('list switches', () => {
  it('are on by their default until the user flips them', () => {
    expect(isSwitchOn(converted, {})).toBe(true)
    expect(isSwitchOn(mine, {})).toBe(false)
    expect(isSwitchOn(converted, { hide_converted: false })).toBe(false)
  })

  it('send the filters of the switches that are on, as one dict', () => {
    expect(getSwitchFilters([converted, mine], {})).toEqual({ converted: 0 })
    expect(
      getSwitchFilters([converted, mine], {
        hide_converted: false,
        mine: true,
      }),
    ).toEqual({ owner: '@me' })
  })

  it('drop a switch with no name or filters', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    expect(getValidSwitches([converted, { label: 'x' }, null])).toEqual([
      converted,
    ])
    expect(warn).toHaveBeenCalledTimes(2)
    warn.mockRestore()
  })

  it("mark records only while the switch is off, and fetch the tag's fields", () => {
    expect(getSwitchTags([converted], {})).toEqual([])
    const tags = getSwitchTags([converted], { hide_converted: false })
    expect(tags).toEqual([converted.tag])
    expect(getTagFields(tags)).toEqual(['converted'])
  })

  it('tag only the records whose condition holds', () => {
    const tags = [converted.tag]
    expect(getRecordTags(tags, { converted: 1 })).toEqual(tags)
    expect(getRecordTags(tags, { converted: 0 })).toEqual([])
  })

  it('show as menu switches that save the choice', () => {
    const set = vi.fn()
    const [option] = getSwitchOptions([converted], {}, set)
    expect(option).toMatchObject({
      label: 'Hide converted leads',
      switch: true,
      switchValue: true,
    })
    option.onClick(false)
    expect(set).toHaveBeenLastCalledWith('hide_converted', false)
    // the palette runs it with no value: it flips
    option.onClick()
    expect(set).toHaveBeenLastCalledWith('hide_converted', false)
  })
})
