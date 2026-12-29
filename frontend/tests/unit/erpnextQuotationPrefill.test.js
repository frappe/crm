import { readFileSync } from 'node:fs'
import path from 'node:path'
import { beforeEach, describe, expect, it, vi } from 'vitest'

const script = readFileSync(
  path.resolve(
    import.meta.dirname,
    '../../../crm/public/js/erpnext_quotation_prefill.js',
  ),
  'utf8',
)

let handlers, frappe, erpnext, frm

// Frappe keeps one form object for every quotation, so the tests reuse `frm`
function open(doc) {
  frm.doc = { docstatus: 0, ...doc }
  handlers.onload(frm)
  handlers.refresh(frm)
}

function openFromDeal(doc) {
  open({
    quotation_to: 'CRM Deal',
    party_name: 'DEAL-1',
    crm_deal: 'DEAL-1',
    contact_person: 'Asha',
    ...doc,
  })
}

// ERPNext sets its own contact for the party, then refreshes the form
function loadPartyDetails(contact) {
  frm.updating_party_details = true
  frm.set_value('contact_person', contact)
  frm.updating_party_details = false
  handlers.refresh(frm)
}

beforeEach(() => {
  frappe = {
    ui: { form: { on: (_, events) => (handlers = events) } },
    call: vi.fn(),
    db: {
      get_doc: vi.fn(async () => ({
        contacts: [{ contact: 'Asha' }, { contact: 'Ravi' }],
      })),
      get_list: vi.fn(async () => [{ name: 'Ravi' }, { name: 'Meera' }]),
    },
  }
  erpnext = { queries: { contact_query: vi.fn(() => 'erpnext query') } }
  new Function('frappe', 'erpnext', script)(frappe, erpnext)
  frm = {
    is_new: () => true,
    get_field: () => null,
    set_query: (_, query) => (frm.query = query),
    set_value(field, value) {
      frm.doc[field] = value
      handlers[field]?.(frm)
    },
  }
})

describe('the contact of a quotation from a deal', () => {
  it.each(['', 'Ravi'])(
    'comes back when ERPNext sets it to "%s"',
    (contact) => {
      openFromDeal()
      loadPartyDetails(contact)
      expect(frm.doc.contact_person).toBe('Asha')
      loadPartyDetails(contact)
      expect(frm.doc.contact_person).toBe('Asha')
    },
  )

  it.each(['', 'Ravi'])('stays "%s" when the user sets that', (contact) => {
    openFromDeal()
    frm.set_value('contact_person', contact)
    handlers.refresh(frm)
    expect(frm.doc.contact_person).toBe(contact)
  })

  it('is not put on the next quotation', () => {
    openFromDeal()
    open({})
    expect(frm.doc.contact_person).toBeUndefined()
  })

  it('is not put back for another party', () => {
    openFromDeal()
    Object.assign(frm.doc, { quotation_to: 'Customer', party_name: 'Acme' })
    loadPartyDetails('')
    expect(frm.doc.contact_person).toBe('')
  })

  it('is not put back on a quotation to the deal’s customer', () => {
    openFromDeal({ quotation_to: 'Customer', party_name: 'Acme' })
    loadPartyDetails('')
    expect(frm.doc.contact_person).toBe('')
  })
})

describe('the contact picker', () => {
  it('lists the contacts on the deal and those linked to it', async () => {
    openFromDeal()
    expect(frm.query(frm.doc)).toEqual({ filters: { name: ['in', []] } })
    await vi.waitFor(() =>
      expect(frm.query(frm.doc)).toEqual({
        filters: { name: ['in', ['Asha', 'Ravi', 'Meera']] },
      }),
    )
  })

  it('uses ERPNext’s query for other parties', () => {
    openFromDeal()
    Object.assign(frm.doc, { quotation_to: 'Customer', party_name: 'Acme' })
    expect(frm.query(frm.doc)).toBe('erpnext query')
  })
})
