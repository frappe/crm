import { describe, it, expect } from 'vitest'

import { formatNumber } from '@/utils/numberFormat'

describe('formatNumber grouping', () => {
  it('keeps a multi-character group separator in order', () => {
    expect(formatNumber(1234567.89, '#, ###.##', 2)).toBe('1, 234, 567.89')
  })

  it('groups single-character and Indian formats as before', () => {
    expect(formatNumber(1234567.89, '#,###.##', 2)).toBe('1,234,567.89')
    expect(formatNumber(1234567.89, '# ###.##', 2)).toBe('1 234 567.89')
    expect(formatNumber(1234567.89, '#,##,###.##', 2)).toBe('12,34,567.89')
  })
})
