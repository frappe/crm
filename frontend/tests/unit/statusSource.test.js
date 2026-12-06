import { describeStatusSource } from '@/utils/statusSource'

describe('describeStatusSource', () => {
  it('names the customer for a message they sent', () => {
    expect(describeStatusSource('Email', '')).toEqual({
      label: 'Customer by email',
      icon: 'lucide-mail',
    })
    expect(describeStatusSource('WhatsApp', '').label).toBe(
      'Customer by WhatsApp',
    )
  })

  it('names the person for a reply or a call', () => {
    expect(describeStatusSource('Email', 'Rishi Jain').label).toBe(
      'Rishi Jain by email',
    )
    expect(describeStatusSource('Call', 'Rishi Jain')).toEqual({
      label: 'Rishi Jain by call',
      icon: 'lucide-phone',
    })
  })

  it('says when a person set it by hand', () => {
    expect(describeStatusSource('Manual', 'Rishi Jain')).toEqual({
      label: 'Rishi Jain, by hand',
      icon: 'lucide-user',
    })
  })

  it('returns nothing for a record with no source yet', () => {
    expect(describeStatusSource('', '')).toBeNull()
    expect(describeStatusSource(null, 'Rishi Jain')).toBeNull()
  })
})
