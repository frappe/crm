import { describe, expect, it } from 'vitest'
import {
  getSlaClock,
  getClockStart,
  getSlaFields,
  getSlaTimeText,
  formatShortDuration,
  hasSla,
} from '@/utils/slaClock'

const at = (time) => new Date(`2026-12-07T${time}:00`)
const firstResponse = {
  sla_status: 'First Response Due',
  sla_creation: '2026-12-07 09:00:00',
  response_by: '2026-12-07 11:00:00',
}

describe('getSlaClock', () => {
  it('counts down while the customer waits', () => {
    const clock = getSlaClock(firstResponse, at('09:30'))
    expect(clock.state).toBe('waiting')
    expect(clock.minutes).toBe(90)
    expect(clock.fraction).toBe(0.25)
  })

  it('turns overdue once the deadline passes', () => {
    const clock = getSlaClock(firstResponse, at('11:20'))
    expect(clock.state).toBe('overdue')
    expect(clock.minutes).toBe(20)
    expect(clock.fraction).toBe(1)
  })

  it('stops at the reply and reports the SLA response time', () => {
    const doc = {
      ...firstResponse,
      sla_status: 'Fulfilled',
      first_responded_on: '2026-12-07 09:30:00',
      first_response_time: 1500,
    }
    const clock = getSlaClock(doc, at('12:00'))
    expect(clock.state).toBe('met')
    expect(clock.minutes).toBe(25)
    expect(clock.fraction).toBe(0.25)
  })

  it('marks a reply after the deadline as late', () => {
    const doc = {
      ...firstResponse,
      sla_status: 'Failed',
      first_responded_on: '2026-12-07 11:20:00',
    }
    const clock = getSlaClock(doc, at('12:00'))
    expect(clock.state).toBe('late')
    expect(clock.minutes).toBe(20)
  })

  it('keeps a late first reply on the first-response clock', () => {
    const doc = {
      ...firstResponse,
      sla_status: 'Failed',
      first_responded_on: '2026-12-07 11:20:00',
      last_responded_on: '2026-12-07 11:20:00',
    }
    const clock = getSlaClock(doc, at('12:00'))
    expect(clock.isRolling).toBe(false)
    expect(clock.state).toBe('late')
    expect(clock.startAt).toEqual(at('09:00'))
  })

  it('counts an unanswered customer message after the first reply as rolling', () => {
    const doc = {
      ...firstResponse,
      sla_status: 'Failed',
      first_responded_on: '2026-12-07 09:20:00',
      last_responded_on: '2026-12-07 09:20:00',
      last_inbound_at: '2026-12-07 10:00:00',
      response_by: '2026-12-07 11:00:00',
    }
    const clock = getSlaClock(doc, at('11:30'))
    expect(clock.isRolling).toBe(true)
    expect(clock.state).toBe('overdue')
    expect(clock.startAt).toEqual(at('10:00'))
  })

  it('restarts the clock at the customer message on a rolling SLA', () => {
    const doc = {
      sla_status: 'Rolling Response Due',
      sla_creation: '2026-12-07 08:00:00',
      first_responded_on: '2026-12-07 08:20:00',
      last_responded_on: '2026-12-07 08:20:00',
      last_inbound_at: '2026-12-07 10:00:00',
      response_by: '2026-12-07 12:00:00',
    }
    const clock = getSlaClock(doc, at('11:00'))
    expect(clock.state).toBe('waiting')
    expect(clock.isRolling).toBe(true)
    expect(clock.startAt).toEqual(new Date('2026-12-07T10:00:00'))
    expect(clock.fraction).toBe(0.5)
  })

  it('has no clock without a deadline', () => {
    expect(getSlaClock({ sla_status: 'First Response Due' })).toBeNull()
  })
})

describe('getClockStart', () => {
  const customerEmail = {
    ...firstResponse,
    communication_status_source: 'Email',
    communication_status_set_on: '2026-12-07 09:01:00',
  }

  it('names the customer message that started the clock', () => {
    const clock = getSlaClock(customerEmail, at('09:30'))
    expect(getClockStart(customerEmail, clock)).toBe('Email')
  })

  it('falls back to the record when the message came later', () => {
    const doc = {
      ...customerEmail,
      communication_status_set_on: '2026-12-07 10:00:00',
    }
    expect(getClockStart(doc, getSlaClock(doc, at('10:30')))).toBe('Created')
  })

  it('does not credit the customer with our reply', () => {
    const doc = { ...customerEmail, communication_status_set_by: 'rishi@x.com' }
    expect(getClockStart(doc, getSlaClock(doc, at('09:30')))).toBe('Created')
  })

  it('says a customer message started a rolling clock', () => {
    const doc = {
      sla_status: 'Rolling Response Due',
      sla_creation: '2026-12-07 08:00:00',
      first_responded_on: '2026-12-07 08:20:00',
      last_responded_on: '2026-12-07 08:20:00',
      last_inbound_at: '2026-12-07 10:00:00',
      response_by: '2026-12-07 12:00:00',
      communication_status_source: 'Call',
    }
    expect(getClockStart(doc, getSlaClock(doc, at('11:00')))).toBe('Message')
  })
})

describe('formatShortDuration', () => {
  it('keeps the two largest units', () => {
    expect(formatShortDuration(0)).toBe('<1m')
    expect(formatShortDuration(20)).toBe('20m')
    expect(formatShortDuration(110)).toBe('1h 50m')
    expect(formatShortDuration(120)).toBe('2h')
    expect(formatShortDuration(60 * 26 + 5)).toBe('1d 2h')
  })
})

describe('getSlaTimeText', () => {
  it('says what is left, how late, or how fast it was met', () => {
    expect(getSlaTimeText({ state: 'waiting', minutes: 110 })).toBe(
      '1h 50m left',
    )
    expect(getSlaTimeText({ state: 'overdue', minutes: 20 })).toBe('20m late')
    expect(getSlaTimeText({ state: 'late', minutes: 20 })).toBe('20m late')
    expect(getSlaTimeText({ state: 'met', minutes: 25 })).toBe('Met in 25m')
  })
})

describe('SLA fields of a doctype', () => {
  const field = (fieldname) => ({ fieldname })

  it('needs sla_status and response_by', () => {
    expect(hasSla({ fields: [field('sla_status')] })).toBe(false)
    expect(hasSla(null)).toBe(false)
    const meta = {
      fields: ['sla_status', 'response_by', 'first_responded_on', 'title'].map(
        field,
      ),
    }
    expect(hasSla(meta)).toBe(true)
    expect(getSlaFields(meta)).toEqual([
      'sla_status',
      'response_by',
      'first_responded_on',
    ])
    expect(getSlaFields({ fields: [field('title')] })).toEqual([])
  })
})
