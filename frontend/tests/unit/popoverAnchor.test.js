import { getBesideRowAnchor, getUnderButtonAnchor } from '@/utils/popoverAnchor'

describe('getBesideRowAnchor', () => {
  it('puts the trigger just above the row, a gap left of the menu', () => {
    // a menu at x 1080 in a 1280px window, its Sort row at y 93
    const anchor = getBesideRowAnchor({ top: 93 }, { left: 1080 }, 1280)
    // 28px trigger + 4px popover gap above the row: the popover's top meets the row's top
    expect(anchor).toEqual({ top: '61px', right: '204px', height: '28px' })
  })
})

describe('getUnderButtonAnchor', () => {
  it('covers the button, so the popover opens under it', () => {
    const button = { top: 55, right: 1260, height: 28 }
    expect(getUnderButtonAnchor(button, 1280)).toEqual({
      top: '55px',
      right: '20px',
      height: '28px',
    })
  })
})
