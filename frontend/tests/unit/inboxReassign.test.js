const call = vi.fn()
const toast = { success: vi.fn(), error: vi.fn() }
vi.mock('frappe-ui', () => ({ call: (...args) => call(...args), toast }))
vi.mock('@/stores/session', () => ({
  sessionStore: () => ({ user: 'me@example.com' }),
}))
vi.mock('@/stores/users', () => ({
  usersStore: () => ({ getUserLabel: (user) => `${user} name` }),
}))

const { useInboxActions } = await import('@/composables/inboxActions')

const item = {
  name: 'item-1',
  user: 'ana@example.com',
  reference_doctype: 'CRM Deal',
  reference_name: 'CRM-DEAL-0001',
}
const record = { doctype: 'CRM Deal', name: 'CRM-DEAL-0001' }
const ADD = 'frappe.desk.form.assign_to.add'
const REMOVE = 'crm.api.record.remove_assignees'
const assigned =
  (...users) =>
  () =>
    Promise.resolve(users)
const methods = () => call.mock.calls.map(([method]) => method)

describe('Inbox reassign', () => {
  beforeEach(() => {
    call.mockReset().mockResolvedValue({})
    toast.success.mockReset()
    toast.error.mockReset()
  })

  // unassigning first clears the holder's ownership, which the new assignee then takes
  it('unassigns the holder, then assigns the new user', async () => {
    const removed = vi.fn()
    const { reassign } = useInboxActions(removed)
    const done = await reassign(item, 'bob@example.com', assigned(item.user))
    expect(done).toBe(true)
    expect(call.mock.calls).toEqual([
      [REMOVE, { ...record, assignees: [item.user] }],
      [ADD, { ...record, assign_to: ['bob@example.com'] }],
    ])
    expect(toast.success).toHaveBeenCalledWith(
      'Reassigned to bob@example.com name',
    )
    // the pane says where the item went; the list does not drop it for it
    expect(removed).not.toHaveBeenCalled()
  })

  it("takes an owner's item from them by assigning only", async () => {
    const { reassign } = useInboxActions(vi.fn())
    await reassign(item, 'bob@example.com', assigned())
    expect(methods()).toEqual([ADD])
  })

  it('only unassigns the holder when the new user is already assigned', async () => {
    const { reassign } = useInboxActions(vi.fn())
    await reassign(
      item,
      'bob@example.com',
      assigned(item.user, 'bob@example.com'),
    )
    expect(methods()).toEqual([REMOVE])
  })

  it('gives the item back to the holder when the assign fails', async () => {
    call
      .mockResolvedValueOnce({})
      .mockRejectedValueOnce({ messages: ['Bob cannot read this deal'] })
    const { reassign, acting } = useInboxActions(vi.fn())
    const done = await reassign(item, 'bob@example.com', assigned(item.user))
    expect(done).toBe(false)
    expect(call.mock.calls.at(-1)).toEqual([
      ADD,
      { ...record, assign_to: [item.user] },
    ])
    expect(toast.error).toHaveBeenCalledWith('Bob cannot read this deal')
    expect(acting.value).toBe(false)
  })

  it('changes nothing when the assignees cannot be read', async () => {
    const { reassign } = useInboxActions(vi.fn())
    const failing = () => Promise.reject(new Error('Network error'))
    expect(await reassign(item, 'bob@example.com', failing)).toBe(false)
    expect(call).not.toHaveBeenCalled()
  })

  it('takes one reassign at a time', async () => {
    const { reassign } = useInboxActions(vi.fn())
    const first = reassign(item, 'bob@example.com', assigned(item.user))
    expect(await reassign(item, 'carol@example.com', assigned(item.user))).toBe(
      false,
    )
    await first
    expect(methods()).toEqual([REMOVE, ADD])
  })

  it('says the item is yours when you take it', async () => {
    const { reassign } = useInboxActions(vi.fn())
    await reassign(item, 'me@example.com', assigned(item.user))
    expect(toast.success).toHaveBeenCalledWith('Assigned to you')
  })
})
