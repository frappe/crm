import { describe, it, expect } from 'vitest'
import { getLostReasonError, hasLostReason } from '@/utils/lostReason'

describe('lost reason', () => {
  it('needs a reason, and notes when the reason is Other', () => {
    expect(getLostReasonError('', '')).toBe('Lost Reason is required')
    expect(getLostReasonError('Other', '')).toMatch(/Lost Notes are required/)
    expect(getLostReasonError('Other', 'Too slow')).toBe('')
    expect(getLostReasonError('Price', '')).toBe('')
  })

  it('counts a record as explained when its reason would save', () => {
    expect(hasLostReason({})).toBe(false)
    expect(hasLostReason({ lost_reason: 'Other' })).toBe(false)
    expect(hasLostReason({ lost_reason: 'Other', lost_notes: 'x' })).toBe(true)
    expect(hasLostReason({ lost_reason: 'Price' })).toBe(true)
  })
})
