// A booked meeting warns before a move or delete emails its guest, also when
// the user can't read the booking and so gets no guest name (is_booking only).
vi.mock('@/stores/users', () => ({
  usersStore: () => ({ getUser: () => ({}) }),
}))
vi.mock('@/utils/dialogs', () => ({ createDialog: vi.fn() }))
vi.mock('@/utils', () => ({ sameArrayContents: vi.fn() }))
vi.mock('@/components/Calendar/utils', () => ({ allTimeSlots: vi.fn() }))
vi.mock('frappe-ui', () => ({
  dayjs: vi.fn(),
  dayjsLocal: vi.fn(),
  createListResource: vi.fn(),
  frappeRequest: vi.fn(),
  getConfig: vi.fn(),
}))

const { bookingOf, deleteEventMessage } = await import('@/composables/event')

const times = {
  starts_on: '2026-12-21 09:00:00',
  ends_on: '2026-12-21 09:30:00',
}

describe('booked meetings', () => {
  it('names the guest when the booking is readable', () => {
    const booking = bookingOf({
      ...times,
      is_booking: true,
      booking_guest: 'vera@example.com',
    })
    expect(booking).toEqual({
      guest: 'vera@example.com',
      startsOn: times.starts_on,
      endsOn: times.ends_on,
    })
    expect(deleteEventMessage(booking)).toContain('vera@example.com')
  })

  it('still warns without the guest when only is_booking comes', () => {
    const booking = bookingOf({
      ...times,
      is_booking: true,
      booking_guest: null,
    })
    expect(booking).toEqual({
      guest: null,
      startsOn: times.starts_on,
      endsOn: times.ends_on,
    })
    expect(deleteEventMessage(booking)).toBe(
      'This cancels the booking, and its guest will get an email saying the meeting is cancelled.',
    )
  })

  it('is no booking for a plain event', () => {
    expect(
      bookingOf({ ...times, is_booking: false, booking_guest: null }),
    ).toBeNull()
    expect(deleteEventMessage(null)).toBe(
      'Are you sure you want to delete this event?',
    )
  })
})
