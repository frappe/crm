import router from '@/router'
import {
  getInboxFilters,
  getSnoozeTimes,
  inboxTime,
  itemRoute,
  oneRowPerRecord,
} from '@/utils/inbox'
import { dayjs, dayjsLocal, setConfig } from 'frappe-ui'

const filtersAt = (path) => getInboxFilters(router.resolve(path))

describe('Inbox route', () => {
  it('opens the Inbox folder of my items by default', () => {
    expect(filtersAt('/inbox')).toEqual({
      folder: 'Inbox',
      scope: 'me',
      user: null,
      channel: null,
    })
  })

  it('reads the folder from the path and the rest from the query', () => {
    expect(
      filtersAt('/inbox/snoozed?scope=user&user=jbkdafap81&channel=WhatsApp'),
    ).toEqual({
      folder: 'Snoozed',
      scope: 'user',
      user: 'jbkdafap81',
      channel: 'WhatsApp',
    })
    expect(filtersAt('/inbox/done?scope=all').folder).toBe('Done')
  })

  it('falls back to my items on an unknown scope or a teammate scope without the teammate', () => {
    expect(filtersAt('/inbox?scope=everyone').scope).toBe('me')
    expect(filtersAt('/inbox?scope=user')).toMatchObject({
      scope: 'me',
      user: null,
    })
    expect(filtersAt('/inbox?scope=all&user=x').user).toBe(null)
    expect(filtersAt('/inbox?channel=SMS').channel).toBe(null)
  })

  it('reads the open item from the path, after the folder or alone', () => {
    expect(router.resolve('/inbox/jc6uajdkn7').params).toMatchObject({
      folder: '',
      item: 'jc6uajdkn7',
    })
    expect(router.resolve('/inbox/snoozed/jc6uajdkn7').params).toMatchObject({
      folder: 'snoozed',
      item: 'jc6uajdkn7',
    })
    expect(filtersAt('/inbox/done/jc6uajdkn7?scope=all')).toMatchObject({
      folder: 'Done',
      scope: 'all',
    })
  })

  it('builds the item path and leaves it out with no item', () => {
    const at = (params) =>
      router.resolve({ name: 'Inbox', params, query: { scope: 'all' } })
        .fullPath
    expect(at({ folder: '', item: 'jc6uajdkn7' })).toBe(
      '/inbox/jc6uajdkn7?scope=all',
    )
    expect(at({ folder: 'done', item: 'jc6uajdkn7' })).toBe(
      '/inbox/done/jc6uajdkn7?scope=all',
    )
    expect(at({ folder: 'snoozed', item: '' })).toBe('/inbox/snoozed?scope=all')
  })
})

describe('oneRowPerRecord', () => {
  const row = (name, user, reference_name = 'CRM-DEAL-1') => ({
    name,
    user,
    reference_doctype: 'CRM Deal',
    reference_name,
  })

  it("keeps the newest row of a record, or the session user's own", () => {
    const rows = [
      row('a', 'rohit'),
      row('b', 'ana'),
      row('c', 'rohit', 'CRM-DEAL-2'),
      row('d', 'priya', 'CRM-DEAL-2'),
    ]
    expect(oneRowPerRecord(rows, 'ana').map((r) => r.name)).toEqual(['b', 'c'])
  })

  it('keeps one row per record when the same name is a lead and a deal', () => {
    const lead = { ...row('e', 'ana', 'X'), reference_doctype: 'CRM Lead' }
    expect(oneRowPerRecord([row('f', 'ana', 'X'), lead], 'ana')).toHaveLength(2)
  })
})

describe('itemRoute', () => {
  it("opens the record on its latest message's tab", () => {
    const item = { reference_doctype: 'CRM Deal', reference_name: 'D-1' }
    expect(itemRoute({ ...item, last_channel: 'WhatsApp' })).toMatchObject({
      name: 'Deal',
      params: { dealId: 'D-1' },
      hash: '#whatsapp',
    })
    expect(itemRoute({ ...item, last_channel: 'Call' }).hash).toBe('#calls')
    expect(
      itemRoute({
        reference_doctype: 'CRM Lead',
        reference_name: 'L-1',
        last_channel: 'Email',
      }),
    ).toMatchObject({ name: 'Lead', hash: '#emails' })
  })
})

describe('inboxTime', () => {
  const now = dayjsLocal('2026-12-16 15:00:00')
  it('shows the time today, then Yesterday, the weekday, the date', () => {
    window.sysdefaults.time_format = 'HH:mm:ss'
    expect(inboxTime('2026-12-16 10:42:00', now)).toBe('10:42')
    expect(inboxTime('2026-12-15 23:59:00', now)).toBe('Yesterday')
    expect(inboxTime('2026-12-14 09:00:00', now)).toBe('Mon')
    expect(inboxTime('2026-12-01 09:00:00', now)).toBe('Dec 1')
    expect(inboxTime('2025-12-01 09:00:00', now)).toBe('Dec 1, 2025')
    expect(inboxTime('2026-12-17 09:00:00', now)).toBe('Tomorrow')
    expect(inboxTime(null, now)).toBe('')
  })
  it("counts days in the user's time zone, not the browser's", () => {
    setConfig('systemTimezone', 'Asia/Kolkata')
    setConfig('localTimezone', 'Pacific/Kiritimati')
    try {
      const tomorrow = dayjs().tz('Pacific/Kiritimati').add(1, 'day')
      const atNine = tomorrow.format('YYYY-MM-DD') + ' 09:00:00'
      // 09:00 in Kolkata is 17:30 in Kiritimati, the same day
      expect(inboxTime(atNine)).toBe('Tomorrow')
    } finally {
      setConfig('systemTimezone', null)
      setConfig('localTimezone', null)
    }
  })
})

describe('getSnoozeTimes', () => {
  const at = (datetime) =>
    Object.fromEntries(
      getSnoozeTimes(dayjs(datetime)).map(({ key, until }) => [key, until]),
    )
  it('offers later today, tomorrow morning and next Monday morning', () => {
    // a Wednesday
    expect(at('2026-12-16 10:15:00')).toEqual({
      later: '2026-12-16 13:15:00',
      tomorrow: '2026-12-17 09:00:00',
      nextWeek: '2026-12-21 09:00:00',
    })
  })
  it('leaves out later today once three hours on is tomorrow', () => {
    expect(at('2026-12-16 21:30:00').later).toBeUndefined()
  })
  it('counts next week from a Sunday and a Monday', () => {
    expect(at('2026-12-20 10:00:00').nextWeek).toBe('2026-12-21 09:00:00')
    expect(at('2026-12-21 10:00:00').nextWeek).toBe('2026-12-28 09:00:00')
  })
})
