import { describe, expect, it, vi } from 'vitest'

const emails = vi.hoisted(() => ({}))

vi.mock('@/stores/users', () => ({
  usersStore: () => ({
    getUser: (id) => ({ name: id, email: emails[id] ?? '' }),
  }),
}))
vi.mock('@/utils/dialogs', () => ({ createDialog: vi.fn() }))

const { eventOrFiltersFor } = await import('@/composables/event')

describe('eventOrFiltersFor', () => {
  it('matches owner by ID and participants by email', () => {
    emails.ab12cd34ef = 'jane@example.com'
    expect(eventOrFiltersFor(['ab12cd34ef'])).toEqual([
      ['owner', 'in', ['ab12cd34ef']],
      ['Event Participants', 'email', 'in', ['jane@example.com']],
    ])
  })

  it('leaves out a participant filter while the email is still empty', () => {
    // a placeholder user: participant email '' would match other people's events
    expect(eventOrFiltersFor(['ef90ab12cd'])).toEqual([
      ['owner', 'in', ['ef90ab12cd']],
    ])
  })

  it('leaves out only the team members whose email is not known yet', () => {
    emails.ab12cd34ef = 'jane@example.com'
    expect(eventOrFiltersFor(['ab12cd34ef', 'ef90ab12cd'])).toEqual([
      ['owner', 'in', ['ab12cd34ef', 'ef90ab12cd']],
      ['Event Participants', 'email', 'in', ['jane@example.com']],
    ])
  })
})
