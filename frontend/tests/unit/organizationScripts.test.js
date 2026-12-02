import { describe, it, expect, vi } from 'vitest'
import { CRMOrganization as OrganizationList } from '@/doctypes/crm_organization/list.js'
import { CRMOrganization as OrganizationRecord } from '@/doctypes/crm_organization/record.js'

vi.mock('@/utils/dialogs', () => ({}))
const organization = { isDirty: false }
vi.mock('@/data/document', () => ({
  useDocument: () => ({ document: organization }),
}))
vi.mock('@/components/EnrichFromWebsite.vue', () => ({ default: {} }))

function record({ name = 'Acme', value = 'Acme Inc', call } = {}) {
  organization.isDirty = false
  const controller = new OrganizationRecord()
  controller.doc = { name, organization_name: value }
  controller.value = value
  controller.oldValue = name
  controller.call = call || vi.fn().mockResolvedValue({})
  controller.router = { push: vi.fn() }
  return controller
}

describe('CRM Organization record script', () => {
  it('renames the record on an organization_name edit, then opens it', async () => {
    const controller = record()
    await controller.organization_name()

    expect(controller.call).toHaveBeenCalledWith('frappe.client.rename_doc', {
      doctype: 'CRM Organization',
      old_name: 'Acme',
      new_name: 'Acme Inc',
    })
    // the save after the hook has nothing left to send
    expect(controller.doc.organization_name).toBe('Acme')
    expect(controller.router.push).toHaveBeenCalledWith({
      name: 'Organization',
      params: { organizationId: 'Acme Inc' },
    })
  })

  it('leaves a new organization, and an unchanged name, alone', async () => {
    const created = record()
    created.doc.__newDocument = true
    await created.organization_name()
    const same = record({ value: 'Acme ' })
    await same.organization_name()

    expect(created.call).not.toHaveBeenCalled()
    expect(same.call).not.toHaveBeenCalled()
    // only spaces added: the field goes back, so nothing saves
    expect(same.doc.organization_name).toBe('Acme')
  })

  it('keeps other unsaved edits: no rename until they are saved', async () => {
    const controller = record()
    organization.isDirty = true
    await controller.organization_name()

    expect(controller.call).not.toHaveBeenCalled()
    expect(controller.doc.organization_name).toBe('Acme')
  })

  it('lists contacts in the side panel, not in a tab', () => {
    const controller = record()
    controller.setFieldProperties = vi.fn()
    controller.onRender()

    expect(controller.tabs.map((tab) => tab.name)).toEqual([
      'Deals',
      'Connections',
    ])
    expect(controller.panelSections).toMatchObject([
      {
        name: 'contacts',
        linkedList: {
          doctype: 'Contact',
          fieldname: 'company_name',
          addExisting: true,
        },
      },
    ])
  })

  it('orders the side panel: contacts, Details, then connections', () => {
    const controller = record()
    controller.setFieldProperties = vi.fn()
    controller.onRender()

    expect(controller.panelSectionOrder).toEqual([
      'contacts',
      'details_section',
      'connections',
    ])
  })

  it('stays on the record when the rename fails', async () => {
    const call = vi.fn().mockRejectedValue({ messages: ['Acme Inc exists'] })
    const controller = record({ call })
    await controller.organization_name()

    expect(controller.router.push).not.toHaveBeenCalled()
    expect(controller.doc.organization_name).toBe('Acme')
  })
})

describe('CRM Organization list script', () => {
  it('shows only the host of the website', () => {
    const controller = new OrganizationList()
    controller.onRender()
    const [column] = controller.columns

    expect(column.fieldname).toBe('website')
    expect(column.format('https://www.acme.com/about')).toBe('acme.com/about')
    expect(column.format(null)).toBe('')
  })
})
