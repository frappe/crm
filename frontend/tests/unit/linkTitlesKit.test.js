// With frappe#49522, CRM's record titles live in the kit's Link title cache, so kit Links
// and CRM pickers read each title once and kit Links see the users CRM seeds.
import { beforeEach, describe, expect, it, vi } from 'vitest'

const { call, kit } = vi.hoisted(() => ({
  call: vi.fn(),
  kit: { getLinkTitle: vi.fn(), setLinkTitles: vi.fn() },
}))
vi.mock('frappe-ui', () => ({ call, createResource: vi.fn() }))
vi.mock('@framework/ui/components/Link', () => kit)

import { getRecordTitle, setRecordTitles } from '@/data/linkTitles'

beforeEach(() => {
  call.mockReset()
  kit.getLinkTitle.mockReset()
  kit.setLinkTitles.mockReset()
})

describe('record titles on a frappe with the kit cache', () => {
  it("gives seeded titles to the kit's cache", () => {
    setRecordTitles('User', { ab12cd34ef: 'Jane Doe' })
    expect(kit.setLinkTitles).toHaveBeenCalledWith('User', {
      ab12cd34ef: 'Jane Doe',
    })
  })

  it("reads titles from the kit's cache, never with its own request", () => {
    kit.getLinkTitle
      .mockReturnValueOnce('Jane Doe')
      .mockReturnValueOnce(undefined)
    expect(getRecordTitle('User', 'ab12cd34ef')).toBe('Jane Doe')
    expect(getRecordTitle('User', 'p1q2r3s4t5')).toBe('')
    expect(kit.getLinkTitle).toHaveBeenCalledWith('User', 'ab12cd34ef')
    expect(call).not.toHaveBeenCalled()
  })

  it('asks the kit nothing for @me', () => {
    expect(getRecordTitle('User', '@me')).toBe('')
    expect(kit.getLinkTitle).not.toHaveBeenCalled()
  })
})
