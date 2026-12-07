// Tasks 1 to 6, 9 and 10 (see ../tasks) in one CRM Deal script:
// task 2 reads the status probability with frappe.client.get_value, task 9
// asks ERPNext CRM Settings' can_create_quotations, and task 10 filters the
// organization by territory (CRM Industry has no territory field).
function setExpectedValue(page) {
  const { deal_value: value = 0, probability = 0 } = page.doc
  page.doc.expected_deal_value = ((value || 0) * (probability || 0)) / 100
}

function websiteUrl(website) {
  return website.startsWith('http') ? website : `https://${website}`
}

export default {
  header: {
    open_website: {
      label: 'Open website',
      icon: 'lucide-globe',
      description: 'Opens the deal website in a new tab',
      hidden: (page) => !page.doc.website,
      run: (page) => page.openUrl(websiteUrl(page.doc.website)),
    },
    recalculate: {
      label: 'Recalculate',
      icon: 'lucide-refresh-cw',
      description: 'Sets the probability from the deal status',
      async run(page) {
        const status = await page.call('frappe.client.get_value', {
          doctype: 'CRM Deal Status',
          fieldname: 'probability',
          filters: { name: page.doc.status },
        })
        page.doc.probability = status?.probability || 0
        setExpectedValue(page)
      },
    },
    create_quotation: {
      label: 'Create quotation',
      description: 'Shown only to users who may create ERPNext quotations',
      hidden: (page) => !page.state.canQuote,
      run: (page) => page.toast.info('A quotation would be created here'),
    },
    reload_from_server: {
      label: 'Reload (method path)',
      description: 'Calls frappe.client.get with the deal, then reloads it',
      run: 'frappe.client.get',
    },
  },
  quickActions: {
    mark_lost: {
      label: 'Mark as lost',
      icon: 'lucide-circle-x',
      description: 'Asks for the lost reason, then saves the deal as Lost',
      hidden: (page) => page.doc.status === 'Lost',
      input: [
        { fieldname: 'lost_reason', fieldtype: 'Link', options: 'CRM Lost Reason', label: 'Lost reason', reqd: 1 },
        { fieldname: 'lost_notes', fieldtype: 'Small Text', label: 'Lost notes' },
      ],
      async run(page, values) {
        page.doc.status = 'Lost'
        page.doc.lost_reason = values.lost_reason
        page.doc.lost_notes = values.lost_notes
        await page.save()
      },
    },
  },
  tabs: {
    emails: { hidden: (page) => page.doc.status === 'Lost' },
  },
  fields: {
    lost_reason: {
      reqd: (page) => page.doc.status === 'Lost',
      hidden: (page) => page.doc.status !== 'Lost',
    },
    lost_notes: { hidden: (page) => page.doc.status !== 'Lost' },
    deal_value: { onChange: setExpectedValue },
    probability: { onChange: setExpectedValue },
    organization: {
      filters: (page) => (page.doc.territory ? { territory: page.doc.territory } : {}),
    },
  },
  async onOpen(page) {
    page.state.canQuote = await page.call(
      'crm.fcrm.doctype.erpnext_crm_settings.erpnext_crm_settings.can_create_quotations',
    )
  },
  beforeSave(page) {
    const today = new Date().toISOString().slice(0, 10)
    if (page.doc.closed_date && page.doc.closed_date < today) {
      page.tabs.activate('details')
      page.fields.focus('closed_date')
      throw page.fields.setError('closed_date', 'The closed date cannot be before today')
    }
  },
}
