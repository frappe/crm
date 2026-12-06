import { useFieldActions } from '@/composables/fieldActions'
import { getContactKind } from '@/utils/genericList'
import { openEmailAway } from '@framework/ui/components/Composer'

const calls = vi.hoisted(() => ({ makeCall: vi.fn() }))
const callEnabled = vi.hoisted(() => ({ value: true }))
const permissions = vi.hoisted(() => ({ email: new Set() }))

vi.mock('@framework/ui/components/Composer', () => ({
  openEmailAway: vi.fn(),
}))
vi.mock('@/stores/global', () => ({
  globalStore: () => ({ makeCall: calls.makeCall }),
}))
vi.mock('@/composables/telephony', () => ({ callEnabled }))
vi.mock('@/data/permission', () => ({
  hasPermission: (doctype, permType) =>
    permType === 'email' && permissions.email.has(doctype),
}))

const EMAIL = { fieldname: 'email_id', fieldtype: 'Data', options: 'Email' }
const MOBILE = { fieldname: 'mobile_no', fieldtype: 'Data', options: 'Phone' }
const PHONE = { fieldname: 'phone', fieldtype: 'Phone' }
const listRow = (doctype, name) => ({ doctype, name, surface: 'list' })

describe('CRM field actions', () => {
  let actions

  beforeEach(() => {
    vi.clearAllMocks()
    callEnabled.value = true
    permissions.email = new Set(['CRM Lead'])
    actions = useFieldActions()
  })

  it('emails a list row through the floating writer', () => {
    const [email] = actions.for(EMAIL, 'ada@x.com', listRow('CRM Lead', 'L-1'))
    expect(email).toMatchObject({ label: 'Email', icon: 'lucide-mail' })
    expect(email.unavailable).toBeUndefined()
    email.run()
    expect(openEmailAway).toHaveBeenCalledWith('CRM Lead', 'L-1', 'ada@x.com')
  })

  it('shows Email disabled, with the reason, without email permission', () => {
    const [email] = actions.for(EMAIL, 'ada@x.com', listRow('Contact', 'C-1'))
    expect(email.unavailable).toBe('You cannot send email from Contact')
  })

  it('calls any doctype’s Phone field through CRM calling', () => {
    for (const [field, doctype] of [
      [PHONE, 'Supplier'],
      [MOBILE, 'Contact'],
    ]) {
      const [call] = actions.for(
        field,
        '+91 98765 43210',
        listRow(doctype, 'X'),
      )
      expect(call).toMatchObject({ label: 'Call', icon: 'lucide-phone' })
      expect(call.unavailable).toBeUndefined()
      call.run()
      expect(calls.makeCall).toHaveBeenLastCalledWith('+91 98765 43210')
    }
  })

  it('shows Call disabled when calling is not set up', () => {
    callEnabled.value = false
    const [call] = actions.for(PHONE, '123', listRow('Supplier', 'S-1'))
    expect(call.unavailable).toBe('Calling is not set up')
  })

  it('has nothing for other fields, empty values or the record page', () => {
    const record = listRow('CRM Lead', 'L-1')
    expect(actions.for({ fieldtype: 'Data' }, 'x', record)).toEqual([])
    expect(actions.for(EMAIL, '', record)).toEqual([])
    expect(actions.for(EMAIL, 'a@x.com', undefined)).toEqual([])
    expect(
      actions.for(EMAIL, 'a@x.com', { ...record, surface: 'record' }),
    ).toEqual([])
  })

  it('calls from a record page too', () => {
    const record = { doctype: 'CRM Lead', name: 'L-1', surface: 'record' }
    const [call] = actions.for(PHONE, '+91 98765 43210', record)
    expect(call.label).toBe('Call')
    call.run()
    expect(calls.makeCall).toHaveBeenLastCalledWith('+91 98765 43210')
  })

  it('reads calling and permission each time, so a late answer shows', () => {
    callEnabled.value = false
    const record = listRow('Supplier', 'S-1')
    expect(actions.for(PHONE, '1', record)[0].unavailable).toBeTruthy()
    callEnabled.value = true
    expect(actions.for(PHONE, '1', record)[0].unavailable).toBeUndefined()
  })

  it('acts on the same fields the list draws as Email and Phone cells', () => {
    const others = [
      { fieldtype: 'Data' },
      { fieldtype: 'Data', options: 'URL' },
      { fieldtype: 'Link', options: 'Contact' },
    ]
    for (const field of [EMAIL, MOBILE, PHONE, ...others]) {
      const labels = actions
        .for(field, 'x', listRow('Contact', 'C-1'))
        .map((action) => action.label)
      const kind = getContactKind(field)
      const label = { email: 'Email', phone: 'Call' }[kind]
      expect(labels).toEqual(label ? [label] : [])
    }
  })
})
