// utils/callLog.js loads without translating anything, so a list script may import it.
import { getCallPartyName, getCallStatusLabel } from '@/utils/callLog'

describe('getCallStatusLabel', () => {
  it('labels an unanswered incoming call as Missed Call', () => {
    expect(getCallStatusLabel('No Answer', 'Incoming')).toBe('Missed Call')
  })

  it('labels an unanswered outgoing call as No Answer', () => {
    expect(getCallStatusLabel('No Answer', 'Outgoing')).toBe('No Answer')
  })

  it('labels a busy call as Declined', () => {
    expect(getCallStatusLabel('Busy', 'Outgoing')).toBe('Declined')
  })

  it('falls back to No Answer when call type is missing', () => {
    expect(getCallStatusLabel('No Answer', undefined)).toBe('No Answer')
  })

  it('leaves other statuses unaffected by call type', () => {
    expect(getCallStatusLabel('Completed', 'Incoming')).toBe('Completed')
    expect(getCallStatusLabel('Completed', 'Outgoing')).toBe('Completed')
  })
})

describe('getCallPartyName', () => {
  it("names a call's party, else gives their number for the server's Unknown", () => {
    expect(getCallPartyName({ label: 'Meera Shah' }, '+91 98200')).toBe(
      'Meera Shah',
    )
    expect(getCallPartyName({ label: 'Unknown' }, '+91 98200')).toBe(
      '+91 98200',
    )
    expect(getCallPartyName({ label: 'Unknown' }, '')).toBe('Unknown')
    expect(getCallPartyName(null, '+91 98200')).toBe('+91 98200')
  })
})
