import { describe, it, expect, vi, beforeEach } from 'vitest'
import { createApp, h, reactive } from 'vue'
import {
  isShownAction,
  itemNamed,
  runRecordScript,
} from '../fixtures/recordPageScript'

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
const capture = vi.fn()
vi.mock('@framework/ui/telemetry', () => ({
  useTelemetry: () => ({ capture }),
}))
const createInDialog = vi.fn()
vi.mock('@/utils/recordDialog', () => ({ createInDialog }))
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
const { default: contactRecord } = await import(
  '@pages/doctypes/contact/record.js'
)
const { default: contactList } = await import('@pages/doctypes/contact/list.js')

function open(doc = {}, call = vi.fn()) {
  return runRecordScript(contactRecord, {
    doctype: 'Contact',
    doc: { name: 'Jane', company_name: 'Acme', ...doc },
    call,
  })
}

describe('Contact record script', () => {
  it('is a page script with no problem', () => {
    expect(open().problems).toEqual([])
  })

  it('lists the deals through their CRM Contacts table, first; Connections tab hidden', () => {
    const { tabs, tabOrder, panelSectionOrder } = open().stores.value

    expect(tabs.map((tab) => tab.name)).toEqual(['deals', 'connections'])
    expect(tabs[0]).toMatchObject({
      label: 'Deals',
      linkedList: {
        doctype: 'CRM Deal',
        childDoctype: 'CRM Contacts',
        fieldname: 'contact',
        label: 'Deal',
      },
    })
    expect(tabs[1].condition()).toBe(false)
    expect(tabOrder).toEqual(['deals'])
    expect(panelSectionOrder).toEqual(['details_section', 'connections'])
  })

  it('draws email and mobile no as dropdowns whose options follow the contact', () => {
    const { stores } = open()
    const email = () => stores.value.fields.email_id

    expect(email()).toMatchObject({ fieldtype: 'Dropdown', read_only: false })
    expect(typeof email().onCreate).toBe('function')
    expect(email().options.map((option) => option.value)).toEqual([
      'jane@a.com',
    ])

    contact.doc.email_ids = [
      ...contact.doc.email_ids,
      { name: 'E2', email_id: 'j@b.com' },
    ]
    expect(email().options.map((option) => option.value)).toEqual([
      'jane@a.com',
      'j@b.com',
    ])
    expect(stores.value.fields.mobile_no).toMatchObject({
      fieldtype: 'Dropdown',
      label: 'Mobile Number',
    })
    expect(stores.value.fields.company_name.label).toBe('Organization')
    expect(typeof stores.value.fields.address.create).toBe('function')
  })

  it('lets the New Contact form type the email and mobile no, and asks for a first name', () => {
    const { fields, quickActions, tabs } = open({ name: undefined }).stores
      .value
    expect(fields.email_id.read_only).toBe(0)
    expect(fields.mobile_no.read_only).toBe(0)
    expect(fields.first_name.reqd).toBe(1)
    expect(typeof fields.address.create).toBe('function')
    // nothing else of the saved contact's fields
    const { email_id, mobile_no, first_name, address, ...others } = fields
    for (const properties of Object.values(others)) {
      expect(Object.values(properties).filter((v) => v !== undefined)).toEqual(
        [],
      )
    }
    expect(quickActions.filter(isShownAction)).toEqual([])
    expect(itemNamed(tabs, 'deals').condition()).toBe(false)
  })

  it('keeps unsaved edits when an email change refreshes the contact', async () => {
    const { call } = await import('frappe-ui')
    call.mockResolvedValueOnce(true)
    contact.isDirty = true
    contact.originalDoc = { name: 'Jane', modified: 'old' }
    contact.doc.first_name = 'Edited'
    contact.reload.mockClear()
    const record = open()
    record.host.call.mockResolvedValue({
      email_ids: [{ name: 'E3', email_id: 'new@a.com' }],
      phone_nos: [],
      email_id: 'new@a.com',
      mobile_no: '',
      modified: 'new',
    })

    await record.stores.value.fields.email_id.onCreate('new@a.com')
    await vi.waitFor(() => expect(contact.doc.email_id).toBe('new@a.com'))
    expect(contact.reload).not.toHaveBeenCalled()
    expect(contact.doc.first_name).toBe('Edited')
    expect(contact.originalDoc.modified).toBe('new')
    expect(contact.originalDoc.email_ids).toEqual(contact.doc.email_ids)
    contact.isDirty = false
  })

  it('starts a New Deal with the contact and its organization when it exists', async () => {
    const record = open({}, vi.fn().mockResolvedValue(1))
    const [deals] = record.stores.value.tabs

    expect(await deals.linkedList.defaults()).toEqual({
      contact: 'Jane',
      organization: 'Acme',
    })
    expect(record.host.call).toHaveBeenCalledWith('frappe.client.get_count', {
      doctype: 'CRM Organization',
      filters: { name: 'Acme' },
    })
  })

  it('names a new organization when none exists by the company name', async () => {
    const defaults = (record) =>
      record.stores.value.tabs[0].linkedList.defaults()
    expect(await defaults(open({}, vi.fn().mockResolvedValue(0)))).toEqual({
      contact: 'Jane',
      organization_name: 'Acme',
    })

    const loose = open({ company_name: '' })
    expect(await defaults(loose)).toEqual({ contact: 'Jane' })
    expect(loose.host.call).not.toHaveBeenCalled()
  })

  describe('Call', () => {
    beforeEach(() => makeCall.mockClear())

    it('is a quick action, not a header button, and calls the mobile no', async () => {
      setEnabled('twilio', true)
      const { stores } = open({ mobile_no: '+91 1' })
      expect(stores.value.actions).toEqual([])
      const action = itemNamed(stores.value.quickActions, 'call')
      expect(action).toMatchObject({ key: 'call', label: 'Call' })
      await action.run()
      expect(makeCall).toHaveBeenCalledWith('+91 1')
    })

    it('shows only while calling is set up and the contact has a mobile no', () => {
      setEnabled('twilio', true)
      const record = open({ mobile_no: '' })
      const call = () =>
        itemNamed(
          record.stores.value.quickActions.filter(isShownAction),
          'call',
        )
      expect(call()).toBeUndefined()
      // it reads the record each time, so it follows a mobile no edit
      record.context.doc.mobile_no = '+91 2'
      expect(call()).toBeDefined()
      setEnabled('twilio', false)
      expect(call()).toBeUndefined()
    })
  })
})

describe('Contact list script', () => {
  it('shows the organization with its logo', () => {
    const column = contactList.columns.company_name
    const cell = mount(column.component, { props: { value: 'Acme' } })
    expect(cell.textContent).toBe('Acme')
    expect(cell.querySelector('img').getAttribute('src')).toBe(
      '/files/acme.png',
    )
    expect(mount(column.component, { props: { value: '' } }).textContent).toBe(
      '',
    )
  })

  const { create } = contactList
  const page = () => ({
    open: vi.fn(),
    fields: {
      setError: (fieldname, message) =>
        Object.assign(new Error(message), { fieldname }),
    },
  })

  it('creates in the Quick Entry layout as New Contact, xl wide', () => {
    expect(create.form).toEqual({
      doctype: 'Contact',
      layout: 'Quick Entry',
      title: 'New Contact',
    })
    expect(create.dialogSize).toBe('xl')
    expect(create.run).toBe('frappe.client.insert')
  })

  it('saves the email and mobile no as the first ones', () => {
    expect(
      create.args(page(), {
        first_name: 'Jane',
        email_id: 'jane@a.com',
        mobile_no: '+91 1',
      }),
    ).toEqual({
      doc: {
        doctype: 'Contact',
        first_name: 'Jane',
        email_ids: [{ email_id: 'jane@a.com', is_primary: 1 }],
        phone_nos: [{ phone: '+91 1', is_primary_mobile_no: 1 }],
      },
    })
    expect(create.args(page(), { first_name: 'Jo' }).doc).toEqual({
      doctype: 'Contact',
      first_name: 'Jo',
    })
  })

  it('stops at a field whose email or mobile no cannot be one', () => {
    expect(() => create.beforeRun(page(), { email_id: 'jane' })).toThrow(
      expect.objectContaining({ fieldname: 'email_id' }),
    )
    expect(() => create.beforeRun(page(), { mobile_no: 'abc' })).toThrow(
      expect.objectContaining({ fieldname: 'mobile_no' }),
    )
    expect(() =>
      create.beforeRun(page(), { email_id: 'j@a.com', mobile_no: '+91 (2)' }),
    ).not.toThrow()
  })

  it('opens the contact from the Contacts page; a linked create stays', () => {
    const fromList = page()
    create.defaults(fromList, {})
    create.afterRun(fromList, { name: 'Jane' })
    expect(fromList.open).toHaveBeenCalledWith('Contact', 'Jane')
    expect(capture).toHaveBeenCalledWith('contact_created')
    const linked = page()
    create.defaults(linked, { company_name: 'Acme' })
    create.afterRun(linked, { name: 'Jo' })
    expect(linked.open).not.toHaveBeenCalled()
  })
})
