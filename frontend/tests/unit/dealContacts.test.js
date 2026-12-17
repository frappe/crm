import { beforeEach, describe, expect, it, vi } from 'vitest'

const resource = { data: null, loading: false, fetch: vi.fn(), reload: vi.fn() }
vi.mock('frappe-ui', () => ({
  call: vi.fn(),
  createResource: () => resource,
  toast: { error: vi.fn(), success: vi.fn() },
}))
vi.mock('@/data/document', () => ({ useDocument: vi.fn() }))
vi.mock('@/utils/whatsappRecipient', () => ({
  withRecipientConfirmation: vi.fn((request) => request()),
}))
// the Contacts list's New, which resolves the contact it made
const createFromList = vi.fn(async () => null)
vi.mock('@/utils/createRecord', () => ({ createFromList }))
const { callEnabled, makeCall } = await vi.hoisted(async () => {
  const { ref } = await import('vue')
  return { callEnabled: ref(true), makeCall: vi.fn() }
})
vi.mock('@/composables/telephony', () => ({ callEnabled }))
vi.mock('@/stores/global', () => ({ globalStore: () => ({ makeCall }) }))

const { getDealContactCommands, useDealContacts } = await import(
  '@/composables/dealContacts'
)

describe('useDealContacts', () => {
  beforeEach(() => {
    resource.data = null
    createFromList.mockClear()
  })

  it('leaves contacts already on the deal out of the picker', () => {
    const { getPickerFilters } = useDealContacts('D1')
    expect(getPickerFilters()).toEqual({})
    resource.data = [{ name: 'C1' }, { name: 'C2' }]
    expect(getPickerFilters()).toEqual({ name: ['not in', ['C1', 'C2']] })
  })

  it('splits the typed name into first and last name', () => {
    useDealContacts('D1').create('  Divya  Rao Menon ', 'Acme')
    expect(createFromList).toHaveBeenCalledWith('Contact', {
      first_name: 'Divya',
      last_name: 'Rao Menon',
      company_name: 'Acme',
    })
  })

  it('adds the contact the form made to the deal; a closed form adds nothing', async () => {
    const { call } = await import('frappe-ui')
    const { useDocument } = await import('@/data/document')
    useDocument.mockReturnValue({ document: { isDirty: true } })
    call.mockClear()
    call.mockResolvedValue(true)
    createFromList.mockResolvedValueOnce({ name: 'C9' })
    await useDealContacts('D1').create('Lata', '')
    await vi.waitFor(() =>
      expect(call).toHaveBeenCalledWith(
        expect.stringContaining('add_contact'),
        expect.objectContaining({ deal: 'D1', contact: 'C9' }),
      ),
    )
    await vi.waitFor(() => expect(resource.reload).toHaveBeenCalled())
    call.mockClear()
    await useDealContacts('D1').create('Lata', '')
    expect(call).not.toHaveBeenCalled()
  })

  it('asks before adding a contact whose WhatsApp chat is on another record', async () => {
    const { call } = await import('frappe-ui')
    const { withRecipientConfirmation } = await import(
      '@/utils/whatsappRecipient'
    )
    const confirm = { confirm_whatsapp_recipient_change: 1 }
    withRecipientConfirmation.mockImplementationOnce((request) =>
      request(confirm),
    )
    call.mockClear()
    call.mockResolvedValue(true)
    resource.data = []
    await useDealContacts('D1').add('C5')
    expect(call).toHaveBeenCalledWith(expect.stringContaining('add_contact'), {
      deal: 'D1',
      contact: 'C5',
      ...confirm,
    })
    call.mockClear()
  })
})

describe('getDealContactCommands', () => {
  const ASHA = {
    name: 'C1',
    full_name: 'Asha',
    is_primary: 1,
    mobile_no: '+91 98',
    email: 'asha@example.com',
  }
  const RAVI = { name: 'C2', full_name: 'Ravi', is_primary: 0 }
  const byLabel = (commands, label) => commands.find((c) => c.label === label)

  beforeEach(() => {
    resource.data = [ASHA, RAVI]
    callEnabled.value = true
  })

  it('sets the primary contact in a second step, the current one ticked', () => {
    const commands = getDealContactCommands({ docname: 'D1' })
    const [asha, ravi] = byLabel(commands, 'Set primary contact').items()
    expect(asha).toMatchObject({
      label: 'Asha',
      checked: true,
      note: 'Primary',
    })
    expect(ravi).toMatchObject({ label: 'Ravi', checked: false })
  })

  it('calls and emails a contact; one with no number or address is greyed', () => {
    const writeEmail = vi.fn()
    const commands = getDealContactCommands({ docname: 'D1', writeEmail })
    const [ashaCall, raviCall] = byLabel(commands, 'Call contact').items()
    ashaCall.run()
    expect(makeCall).toHaveBeenCalledWith('+91 98')
    expect(raviCall).toMatchObject({ disabled: true, note: 'No mobile number' })
    const [ashaEmail] = byLabel(commands, 'Email contact').items()
    ashaEmail.run()
    expect(writeEmail).toHaveBeenCalledWith('asha@example.com')
  })

  it('leaves out Call while calling is off, and Email on a record without email', () => {
    callEnabled.value = false
    const labels = getDealContactCommands({ docname: 'D1' }).map((c) => c.label)
    expect(labels).toEqual([
      'Add contact',
      'Set primary contact',
      'Remove contact',
    ])
  })

  it("picks a contact to add, the organization's first, or creates one", async () => {
    const { call } = await import('frappe-ui')
    call.mockImplementation(async (method, { filters }) =>
      filters.company_name
        ? [{ value: 'C3', label: 'Meena' }]
        : [
            { value: 'C3', label: 'Meena' },
            { value: 'C4', label: 'Arjun', description: 'Arjun, Globex' },
          ],
    )
    const doc = { organization: 'Acme' }
    const [add] = getDealContactCommands({ docname: 'D1', doc })
    const picks = await add.items()
    expect(picks.map((pick) => [pick.label, pick.note])).toEqual([
      ['Meena', 'Acme'],
      ['Arjun', 'Globex'],
      ['Create new contact', undefined],
    ])
    expect(call.mock.calls[0][1].filters).toEqual({
      name: ['not in', ['C1', 'C2']],
      company_name: 'Acme',
    })
    expect(picks[2].alwaysShown).toBe(true)
    createFromList.mockClear()
    picks[2].run('Lata Rao')
    const [[, values]] = createFromList.mock.calls
    expect(values).toMatchObject({
      first_name: 'Lata',
      last_name: 'Rao',
      company_name: 'Acme',
    })
  })

  it('adds a contact on a phone from its tab, not from a palette step', () => {
    const labels = getDealContactCommands({ docname: 'D1', isPhone: true }).map(
      (c) => c.label,
    )
    expect(labels).not.toContain('Add contact')
  })

  it('greys each step while the deal has no contacts', () => {
    resource.data = []
    const commands = getDealContactCommands({ docname: 'D1', isPhone: true })
    expect(
      commands.every((c) => c.disabled && c.note === 'No contacts yet'),
    ).toBe(true)
  })
})
