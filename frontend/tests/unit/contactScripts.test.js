import { describe, it, expect, vi, beforeEach } from 'vitest'
import { createApp, h, isRef, reactive } from 'vue'

// renders a component into a detached element
function mount(component, { props }) {
  const el = document.createElement('div')
  createApp({ render: () => h(component, props) }).mount(el)
  return el
}

const contact = reactive({
  doc: {
    name: 'Jane',
    email_id: 'jane@a.com',
    email_ids: [{ name: 'E1', email_id: 'jane@a.com' }],
    phone_nos: [],
  },
  reload: vi.fn(),
})
vi.mock('@/data/document', () => ({
  useDocument: () => ({ document: contact }),
}))
vi.mock('@/utils/dialogs', () => ({}))
vi.mock('@/composables/doctypeModal', () => ({ useDoctypeModal: () => ({}) }))
const makeCall = vi.fn()
vi.mock('@/stores/global', () => ({ globalStore: () => ({ makeCall }) }))
const organizations = { Acme: { organization_logo: '/files/acme.png' } }
vi.mock('@/stores/organizations', () => ({
  organizationsStore: () => ({
    getOrganization: (name) => organizations[name],
  }),
}))
vi.mock('@/components/Modals/ContactModal.vue', () => ({
  default: { name: 'ContactModal' },
}))
vi.mock('frappe-ui', () => ({
  Button: {
    props: ['label'],
    setup: (props) => () => h('button', props.label),
  },
  Avatar: {
    props: ['image', 'label'],
    setup: (props) => () => h('img', { src: props.image, alt: props.label }),
  },
  call: vi.fn(),
  createResource: vi.fn(),
  toast: { success: vi.fn() },
}))

const { setEnabled } = await import('@/composables/telephony')
const { Contact: ContactRecord } = await import('@/doctypes/contact/record.js')
const { Contact: ContactList } = await import('@/doctypes/contact/list.js')

function record(doc = {}) {
  const controller = new ContactRecord()
  controller.doc = { name: 'Jane', company_name: 'Acme', ...doc }
  controller.call = vi.fn()
  controller.properties = {}
  controller.setFieldProperties = (fieldname, properties) =>
    Object.assign((controller.properties[fieldname] ??= {}), properties)
  return controller
}

describe('Contact record script', () => {
  it('lists the deals through their CRM Contacts table, first; Connections tab hidden', () => {
    const controller = record()
    controller.onRender()

    expect(controller.tabs.map((tab) => tab.name)).toEqual([
      'Deals',
      'Connections',
    ])
    expect(controller.tabs[0].linkedList).toMatchObject({
      doctype: 'CRM Deal',
      childDoctype: 'CRM Contacts',
      fieldname: 'contact',
      label: 'Deal',
    })
    expect(controller.tabs[1].condition).toBe(false)
    expect(controller.tabOrder).toEqual(['deals'])
    expect(controller.panelSectionOrder).toEqual([
      'details_section',
      'connections',
    ])
  })

  it('draws email and mobile no as dropdowns whose options follow the contact', () => {
    const controller = record()
    controller.onRender()
    const email = controller.properties.email_id

    expect(email).toMatchObject({ fieldtype: 'Dropdown', read_only: false })
    expect(typeof email.onCreate).toBe('function')
    expect(isRef(email.options)).toBe(true)
    expect(email.options.value.map((option) => option.value)).toEqual([
      'jane@a.com',
    ])

    contact.doc.email_ids = [
      ...contact.doc.email_ids,
      { name: 'E2', email_id: 'j@b.com' },
    ]
    expect(email.options.value.map((option) => option.value)).toEqual([
      'jane@a.com',
      'j@b.com',
    ])
    expect(controller.properties.mobile_no).toMatchObject({
      fieldtype: 'Dropdown',
      label: 'Mobile Number',
    })
    expect(controller.properties.company_name.label).toBe('Organization')
    expect(typeof controller.properties.address.create).toBe('function')
  })

  it('leaves a New Contact dialog, which shares the new record, alone', () => {
    const controller = record({ name: undefined })
    controller.onRender()
    expect(controller.properties).toEqual({})
    expect(controller.tabs).toBeUndefined()
  })

  it('keeps unsaved edits when an email change refreshes the contact', async () => {
    const { call } = await import('frappe-ui')
    call.mockResolvedValueOnce(true)
    contact.isDirty = true
    contact.originalDoc = { name: 'Jane', modified: 'old' }
    contact.doc.first_name = 'Edited'
    contact.reload.mockClear()
    const controller = record()
    controller.call.mockResolvedValue({
      email_ids: [{ name: 'E3', email_id: 'new@a.com' }],
      phone_nos: [],
      email_id: 'new@a.com',
      mobile_no: '',
      modified: 'new',
    })
    controller.onRender()

    await controller.properties.email_id.onCreate('new@a.com')
    await vi.waitFor(() => expect(contact.doc.email_id).toBe('new@a.com'))
    expect(contact.reload).not.toHaveBeenCalled()
    expect(contact.doc.first_name).toBe('Edited')
    expect(contact.originalDoc.modified).toBe('new')
    expect(contact.originalDoc.email_ids).toEqual(contact.doc.email_ids)
    contact.isDirty = false
  })

  it('starts a New Deal with the contact and its organization when it exists', async () => {
    const controller = record()
    controller.call.mockResolvedValue(1)

    expect(await controller.getDealDefaults()).toEqual({
      contact: 'Jane',
      organization: 'Acme',
    })
    expect(controller.call).toHaveBeenCalledWith('frappe.client.get_count', {
      doctype: 'CRM Organization',
      filters: { name: 'Acme' },
    })
  })

  it('names a new organization when none exists by the company name', async () => {
    const controller = record()
    controller.call.mockResolvedValue(0)
    expect(await controller.getDealDefaults()).toEqual({
      contact: 'Jane',
      organization_name: 'Acme',
    })

    const loose = record({ company_name: '' })
    expect(await loose.getDealDefaults()).toEqual({ contact: 'Jane' })
    expect(loose.call).not.toHaveBeenCalled()
  })

  it('reads the New Deal defaults from the tab', async () => {
    const controller = record()
    controller.call.mockResolvedValue(1)
    controller.onRender()
    expect(await controller.tabs[0].linkedList.defaults()).toEqual({
      contact: 'Jane',
      organization: 'Acme',
    })
  })

  describe('Call', () => {
    beforeEach(() => makeCall.mockClear())

    function callAction(doc) {
      const controller = record(doc)
      controller.onRender()
      const [action] = controller.quickActions
      expect(action).toMatchObject({ key: 'call', label: 'Call' })
      return { controller, action }
    }

    it('is a quick action, not a header button, and calls the mobile no', () => {
      setEnabled('twilio', true)
      const { controller, action } = callAction({ mobile_no: '+91 1' })
      expect(controller.header).toBeUndefined()
      expect(action.condition()).toBe(true)
      action.run()
      expect(makeCall).toHaveBeenCalledWith('+91 1')
    })

    it('shows only while calling is set up and the contact has a mobile no', () => {
      setEnabled('twilio', true)
      const { controller, action } = callAction({ mobile_no: '' })
      expect(action.condition()).toBe(false)
      // it reads the record each time, so it follows a mobile no edit
      controller.doc.mobile_no = '+91 2'
      expect(action.condition()).toBe(true)
      setEnabled('twilio', false)
      expect(action.condition()).toBe(false)
    })
  })
})

describe('Contact list script', () => {
  it('shows the organization with its logo, and creates in ContactModal', () => {
    const controller = new ContactList()
    controller.onRender()
    const [column] = controller.columns

    expect(column.fieldname).toBe('company_name')
    const cell = mount(column.component, { props: { value: 'Acme' } })
    expect(cell.textContent).toBe('Acme')
    expect(cell.querySelector('img').getAttribute('src')).toBe(
      '/files/acme.png',
    )
    expect(mount(column.component, { props: { value: '' } }).textContent).toBe(
      '',
    )
    expect(controller.create.component.name).toBe('ContactModal')
  })
})
