import { describe, it, expect, vi } from 'vitest'
import organizationList from '@pages/doctypes/crm_organization/list.js'
import organizationRecord from '@pages/doctypes/crm_organization/record.js'
import { getDoctypeRoute } from '@/utils/doctypeRoutes'
import { itemNamed, runRecordScript } from '../fixtures/recordPageScript'

vi.mock('@/utils/dialogs', () => ({}))
const organization = { isDirty: false }
vi.mock('@/data/document', () => ({
  useDocument: () => ({ document: organization }),
}))
vi.mock('@/components/EnrichFromWebsite.vue', () => ({ default: {} }))

function open({ name = 'Acme', call } = {}) {
  organization.isDirty = false
  return runRecordScript(organizationRecord, {
    doctype: 'CRM Organization',
    doc: { name, organization_name: name },
    call: call || vi.fn().mockResolvedValue({}),
  })
}

describe('CRM Organization record script', () => {
  it('is a page script with no problem', () => {
    expect(open().problems).toEqual([])
  })

  it('renames the record on an organization_name edit, then opens it', async () => {
    const record = open()
    await record.change('organization_name', 'Acme Inc')

    expect(record.host.call).toHaveBeenCalledWith('frappe.client.rename_doc', {
      doctype: 'CRM Organization',
      old_name: 'Acme',
      new_name: 'Acme Inc',
    })
    // the save after the hook has nothing left to send
    expect(record.context.doc.organization_name).toBe('Acme')
    expect(record.host.open).toHaveBeenCalledWith(
      'CRM Organization',
      'Acme Inc',
    )
    // page.open's route, as the class script pushed it
    expect(getDoctypeRoute('CRM Organization', 'Acme Inc')).toEqual({
      name: 'Organization',
      params: { organizationId: 'Acme Inc' },
    })
  })

  it('leaves a new organization, and an unchanged name, alone', async () => {
    const created = open({ name: '' })
    await created.change('organization_name', 'Acme Inc')
    const same = open()
    await same.change('organization_name', 'Acme ')

    expect(created.host.call).not.toHaveBeenCalled()
    expect(created.context.doc.organization_name).toBe('Acme Inc')
    expect(same.host.call).not.toHaveBeenCalled()
    // only spaces added: the field goes back, so nothing saves
    expect(same.context.doc.organization_name).toBe('Acme')
  })

  it('keeps other unsaved edits: no rename until they are saved', async () => {
    const record = open()
    organization.isDirty = true
    await record.change('organization_name', 'Acme Inc')

    expect(record.host.call).not.toHaveBeenCalled()
    expect(record.context.doc.organization_name).toBe('Acme')
  })

  it('lists contacts in the side panel, not in a tab', () => {
    const { tabs, panelSections } = open().stores.value

    expect(tabs.map((tab) => tab.label)).toEqual(['Deals', undefined])
    expect(itemNamed(tabs, 'connections').condition()).toBe(false)
    expect(panelSections).toMatchObject([
      {
        name: 'contacts',
        label: 'Contacts',
        linkedList: {
          doctype: 'Contact',
          fieldname: 'company_name',
          addExisting: true,
        },
      },
    ])
  })

  it('orders the side panel: contacts, Details, then connections', () => {
    expect(open().stores.value.panelSectionOrder).toEqual([
      'contacts',
      'details_section',
      'connections',
    ])
  })

  it('stays on the record when the rename fails', async () => {
    const call = vi.fn().mockRejectedValue({ messages: ['Acme Inc exists'] })
    const record = open({ call })
    await record.change('organization_name', 'Acme Inc')

    expect(record.host.open).not.toHaveBeenCalled()
    expect(record.context.doc.organization_name).toBe('Acme')
  })

  it('opens the Address dialog for the record from its address field', () => {
    const { address } = open().stores.value.fields
    expect(typeof address.create).toBe('function')
    expect(typeof address.edit).toBe('function')
  })
})

describe('CRM Organization list script', () => {
  it('shows only the host of the website', () => {
    const column = organizationList.columns.website
    expect(column.format('https://www.acme.com/about')).toBe('acme.com/about')
    expect(column.format(null)).toBe('')
  })
})
