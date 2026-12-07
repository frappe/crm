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
