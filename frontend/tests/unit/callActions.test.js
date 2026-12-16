// A call log's actions by its type and status (doctypes/crm_call_log/callActions.js).
import {
  getCallActions,
  getCallMedium,
  getCallRowActions,
} from '@pages/doctypes/crm_call_log/callActions'

const names = (items) => items.map((item) => item.name)

function actionsFor(type, status, options = {}) {
  const { hasRecording = false, ...rest } = options
  return getCallActions({
    call: { type, status, hasRecording },
    isLinked: true,
    canCall: true,
    canWrite: true,
    ...rest,
  })
}

describe('getCallActions', () => {
  it.each([
    ['Outgoing', 'Completed', 'call_again', false],
    ['Outgoing', 'No Answer', 'call_again', false],
    ['Outgoing', 'Busy', 'call_again', false],
    ['Outgoing', 'Failed', 'call_again', false],
    ['Incoming', 'Completed', 'call_back', false],
    ['Incoming', 'No Answer', 'call_back', true],
  ])('%s %s: %s (solid %s)', (type, status, name, solid) => {
    const { primary } = actionsFor(type, status)
    expect(primary.name).toBe(name)
    expect(Boolean(primary.solid)).toBe(solid)
  })

  it('offers no call while the call is still going', () => {
    expect(actionsFor('Outgoing', 'Ringing').primary).toBeNull()
  })

  it('offers no call when Twilio and Exotel are not set up', () => {
    expect(
      actionsFor('Incoming', 'No Answer', { canCall: false }).primary,
    ).toBeNull()
  })

  it('adds a follow-up task only to an outgoing call no one answered', () => {
    expect(names(actionsFor('Outgoing', 'No Answer').menu)).toEqual([
      'add_note',
      'add_task',
      'add_follow_up',
    ])
    expect(names(actionsFor('Outgoing', 'Completed').menu)).toEqual([
      'add_note',
      'add_task',
    ])
    expect(names(actionsFor('Incoming', 'No Answer').menu)).not.toContain(
      'add_follow_up',
    )
  })

  it('downloads a recording when there is one', () => {
    const { menu } = actionsFor('Outgoing', 'Completed', { hasRecording: true })
    expect(names(menu).at(-1)).toBe('download_recording')
  })

  it('puts Create Lead next to the call button for a call with no lead or deal', () => {
    const unknown = actionsFor('Incoming', 'Completed', { isLinked: false })
    expect(unknown.primary.name).toBe('call_back')
    expect(names(unknown.buttons)).toEqual(['create_lead'])
    expect(actionsFor('Incoming', 'Completed').buttons).toEqual([])
  })

  it('offers nothing that writes to a call the user cannot change', () => {
    const readOnly = actionsFor('Outgoing', 'No Answer', {
      isLinked: false,
      canWrite: false,
      hasRecording: true,
    })
    expect(readOnly.primary.name).toBe('call_again')
    expect(readOnly.buttons).toEqual([])
    expect(names(readOnly.menu)).toEqual(['download_recording'])
  })
})

describe('getCallRowActions', () => {
  it('is the call button, then Create Lead for an unknown number', () => {
    const row = getCallRowActions({
      call: { type: 'Incoming', status: 'No Answer' },
      isLinked: false,
      canCall: true,
      canWrite: true,
    })
    expect(names(row)).toEqual(['call_back', 'create_lead'])
  })
})

describe('getCallMedium', () => {
  const only =
    (...set) =>
    (name) =>
      set.includes(name)

  it('uses the call’s own medium while it is set up', () => {
    expect(getCallMedium('Exotel', only('Twilio', 'Exotel'), 'Twilio')).toBe(
      'Exotel',
    )
  })

  it('falls back to the user’s default, else lets the call bar choose', () => {
    expect(getCallMedium('Exotel', only('Twilio'), 'Twilio')).toBe('Twilio')
    expect(getCallMedium('Manual', only('Twilio', 'Exotel'), null)).toBeNull()
    expect(getCallMedium('Exotel', only('Twilio'), 'Exotel')).toBeNull()
  })
})
