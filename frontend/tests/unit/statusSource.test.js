import { describe, expect, it } from 'vitest'
import { describeStatusSource } from '@/utils/statusSource'

describe('describeStatusSource', () => {
  it('names the customer for a message they sent', () => {
    expect(describeStatusSource('Email', '')).toEqual({
      label: 'Customer emailed',
      icon: 'lucide-mail',
      isByHand: false,
      isCustomer: true,
    })
    expect(describeStatusSource('WhatsApp', '').label).toBe(
      'Customer messaged on WhatsApp',
    )
  })

  it('names the person for a reply or a call', () => {
    const email = describeStatusSource('Email', 'Rishi Jain')
    expect(email.label).toBe('Rishi Jain emailed')
    expect(email.isCustomer).toBe(false)
    expect(describeStatusSource('Call', 'Rishi Jain').label).toBe(
      'Rishi Jain called',
    )
    expect(describeStatusSource('Call', '').label).toBe('A call from CRM')
  })

  it('says when a person set it by hand', () => {
    expect(describeStatusSource('Manual', 'Rishi Jain')).toEqual({
      label: 'Rishi Jain, by hand',
      icon: 'lucide-user',
      isByHand: true,
      isCustomer: false,
    })
  })

  it('returns nothing for a record with no source yet', () => {
    expect(describeStatusSource('', '')).toBeNull()
    expect(describeStatusSource(null, 'Rishi Jain')).toBeNull()
  })
})
