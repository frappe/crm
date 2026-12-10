import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { formatRange, formatter } from '@/utils/dashboard'

// The picker hands over plain YYYY-MM-DD days. West of UTC, reading one as a UTC
// midnight showed the day before, so the label is checked in a negative-offset zone.
describe('dashboard period label', () => {
  const originalTz = process.env.TZ

  beforeEach(() => {
    process.env.TZ = 'America/New_York'
    vi.useFakeTimers()
    vi.setSystemTime(new Date(2026, 11, 10, 12))
  })

  afterEach(() => {
    vi.useRealTimers()
    if (originalTz === undefined) delete process.env.TZ
    else process.env.TZ = originalTz
  })

  it('shows the picked day, not the day before', () => {
    expect(formatRange('2026-12-01')).toBe('Dec 1')
  })

  it('keeps the year of a day that starts a year', () => {
    expect(formatRange('2026-01-01')).toBe('Jan 1')
    expect(formatRange('2025-01-01')).toBe('Jan 1, 2025')
  })

  it('labels a picked range with its first and last day', () => {
    expect(formatter(['2026-12-01', '2026-12-07'])).toBe('Dec 1 to Dec 7')
    expect(formatter('2026-11-01,2026-11-30')).toBe('Nov 1 to Nov 30')
  })
})
