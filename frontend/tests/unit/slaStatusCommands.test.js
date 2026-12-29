const capture = vi.fn()
vi.mock('@framework/ui/telemetry', () => ({
  useTelemetry: () => ({ capture }),
}))
vi.mock('@/stores/statuses', () => ({
  statusesStore: () => ({
    communicationStatuses: { data: [{ name: 'Open' }, { name: 'Replied' }] },
  }),
}))
vi.mock('@/stores/users', () => ({
  usersStore: () => ({ getUser: () => ({}) }),
}))

const { getSlaStatusCommands } = await import('@/composables/slaStatus')

describe('getSlaStatusCommands', () => {
  it("sets the SLA's status from a second step, the current one ticked", () => {
    const onPick = vi.fn()
    const [change] = getSlaStatusCommands('Open', onPick)
    expect(change).toMatchObject({ label: 'Change SLA status', note: 'Open' })
    const [open, replied] = change.items()
    expect([open.checked, replied.checked]).toEqual([true, false])
    replied.run()
    expect(onPick).toHaveBeenCalledWith('Replied')
    expect(capture).toHaveBeenCalledWith('sla_status_change')
  })
})

const { getSlaIconState } = await import('@/composables/slaStatus')

describe('getSlaIconState', () => {
  it('follows the clock when there is one', () => {
    expect(getSlaIconState({}, { state: 'waiting' })).toBe('waiting')
  })

  it('reads a status that has no deadline', () => {
    expect(getSlaIconState({ sla_status: 'Fulfilled' }, null)).toBe('met')
    expect(
      getSlaIconState(
        { sla_status: 'Failed', first_responded_on: '2026-12-09 10:00:00' },
        null,
      ),
    ).toBe('late')
    expect(getSlaIconState({ sla_status: 'Failed' }, null)).toBe('overdue')
    expect(getSlaIconState({ sla_status: 'First Response Due' }, null)).toBe('')
  })
})
