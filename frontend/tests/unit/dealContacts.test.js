import { beforeEach, describe, expect, it, vi } from 'vitest'

const resource = { data: null, loading: false, fetch: vi.fn() }
vi.mock('frappe-ui', () => ({
  call: vi.fn(),
  createResource: () => resource,
  toast: { error: vi.fn(), success: vi.fn() },
}))
vi.mock('@/components/Modals/ContactModal.vue', () => ({
  default: { name: 'ContactModal' },
}))
vi.mock('@/data/document', () => ({ useDocument: vi.fn() }))
vi.mock('@/utils/whatsappRecipient', () => ({
  withRecipientConfirmation: vi.fn(),
}))
const showComponentDialog = vi.fn()
vi.mock('@/utils/componentDialogs', () => ({ showComponentDialog }))

const { useDealContacts } = await import('@/composables/dealContacts')

describe('useDealContacts', () => {
  beforeEach(() => {
    resource.data = null
    showComponentDialog.mockClear()
  })

  it('leaves contacts already on the deal out of the picker', () => {
    const { getPickerFilters } = useDealContacts('D1')
    expect(getPickerFilters()).toEqual({})
    resource.data = [{ name: 'C1' }, { name: 'C2' }]
    expect(getPickerFilters()).toEqual({ name: ['not in', ['C1', 'C2']] })
  })

  it('splits the typed name into first and last name', () => {
    useDealContacts('D1').create('  Divya  Rao Menon ', 'Acme')
    const [[, props]] = showComponentDialog.mock.calls
    expect(props.contact).toEqual({
      first_name: 'Divya',
      last_name: 'Rao Menon',
      company_name: 'Acme',
    })
  })
})
