import { dealContactGroups, linkGroupsOf } from '@/utils/fieldTransforms'

const contactField = {
  fieldname: 'contact',
  fieldtype: 'Link',
  options: 'Contact',
  label: 'Contact',
}

describe('dealContactGroups', () => {
  it("lists the organization's contacts first, then every other contact", () => {
    expect(dealContactGroups('Frappe')).toEqual([
      { label: 'Contacts at Frappe', filters: { company_name: 'Frappe' } },
      { label: 'Other contacts' },
    ])
  })

  it('gives no sections without an organization', () => {
    expect(dealContactGroups('')).toBeNull()
    expect(dealContactGroups(undefined)).toBeNull()
  })
})

describe('linkGroupsOf', () => {
  it("gives a Deal's contact its organization's sections", () => {
    expect(
      linkGroupsOf(contactField, { organization: 'Frappe' }, 'CRM Deal'),
    ).toEqual(dealContactGroups('Frappe'))
  })

  it('gives none without an organization or a doc', () => {
    expect(
      linkGroupsOf(contactField, { organization: '' }, 'CRM Deal'),
    ).toBeUndefined()
    expect(linkGroupsOf(contactField, null, 'CRM Deal')).toBeUndefined()
  })

  it("gives none to a field that is not a Deal's contact Link", () => {
    const deal = { organization: 'Frappe' }
    expect(linkGroupsOf(contactField, deal, 'CRM Lead')).toBeUndefined()
    expect(
      linkGroupsOf({ ...contactField, fieldname: 'primary' }, deal, 'CRM Deal'),
    ).toBeUndefined()
    expect(
      linkGroupsOf({ ...contactField, options: 'User' }, deal, 'CRM Deal'),
    ).toBeUndefined()
    expect(
      linkGroupsOf({ ...contactField, fieldtype: 'Data' }, deal, 'CRM Deal'),
    ).toBeUndefined()
    expect(linkGroupsOf(null, deal, 'CRM Deal')).toBeUndefined()
  })
})
