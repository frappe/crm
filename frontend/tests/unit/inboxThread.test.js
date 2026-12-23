import {
  countFiles,
  getEmailCount,
  getThreadPeople,
  getThreadSpan,
  getTimeRange,
  needsReply,
} from '@/utils/inboxThread'
import { dayjsLocal } from 'frappe-ui'

const now = dayjsLocal('2026-12-23 12:00:00')
const email = (timestamp, data = {}, author) => ({
  key: timestamp,
  timestamp,
  author,
  data,
})
const thread = [
  email('2026-12-17 09:00:00'),
  email('2026-12-22 10:00:00', { attachments: [{}, {}] }),
  email('2026-12-23 08:00:00', { attachments: [{}] }),
]

describe('Needs reply', () => {
  const sent = email('2026-12-22 10:00:00', { sentOrReceived: 'Sent' })
  const received = email('2026-12-23 10:00:00', { sentOrReceived: 'Received' })

  it('shows when the latest email came from the other side', () => {
    expect(needsReply([sent, received])).toBe(true)
    expect(needsReply([received, sent])).toBe(false)
  })

  it('stays off when Frappe does not say who wrote it', () => {
    const unknown = email('2026-12-23 10:00:00', { deliveryStatus: '' })
    expect(needsReply([received, unknown])).toBe(false)
    expect(needsReply([])).toBe(false)
  })
})

describe('thread facts', () => {
  it('counts the emails since the first one', () => {
    expect(getThreadSpan(thread, { now })).toBe('3 emails since Thu')
    expect(getThreadSpan(thread.slice(1), { now })).toBe(
      '2 emails since yesterday',
    )
  })

  it('gives a lower bound and no start while older emails are not loaded', () => {
    expect(getThreadSpan(thread, { now, hasOlder: true })).toBe('3+ emails')
    expect(getEmailCount(thread, { hasOlder: true })).toBe('3+ emails')
    expect(getEmailCount(thread.slice(0, 1), { hasOlder: true })).toBe('')
  })

  it('counts a closed thread', () => {
    expect(getEmailCount(thread)).toBe('3 emails')
    expect(getEmailCount(thread.slice(0, 1))).toBe('1 email')
  })

  it('counts the files of every email', () => {
    expect(countFiles(thread)).toBe(3)
    expect(countFiles(thread.slice(0, 1))).toBe(0)
  })

  it('gives the time range of the earlier emails', () => {
    expect(getTimeRange(thread.slice(0, 2), now)).toBe('Thu – Yesterday')
    expect(getTimeRange(thread.slice(1, 2), now)).toBe('Yesterday')
  })

  it('names the people who wrote, then those only addressed, once each', () => {
    const emails = [
      email(
        '2026-12-22 10:00:00',
        { sender: 'Ana <ana@x.com>', to: 'me@z.com', cc: 'Bo <bo@x.com>' },
        { fullname: 'Ana Silva', image: '/ana.png' },
      ),
      email('2026-12-23 10:00:00', {
        sender: 'Me <ME@z.com>',
        to: 'ANA@x.com',
      }),
    ]
    expect(getThreadPeople(emails, 'me@z.com')).toEqual([
      {
        address: 'ana@x.com',
        name: 'Ana Silva',
        label: 'Ana Silva',
        image: '/ana.png',
      },
      { address: 'ME@z.com', name: 'me', label: 'me', image: undefined },
      {
        address: 'bo@x.com',
        name: 'Bo',
        label: 'Bo',
        image: undefined,
      },
    ])
  })
})
