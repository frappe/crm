// Create Quotation from CRM Deal: with the ERPNext integration on, the deal header gets
// Create Quotation (for users who may create quotations) and View Customer (once the deal has one).
async function setCanQuote(page) {
  page.state.canQuote = await page.call(
    'crm.fcrm.doctype.erpnext_crm_settings.erpnext_crm_settings.can_create_quotations',
  )
}

async function setCustomerUrl(page) {
  try {
    page.state.customerUrl = await page.call(
      'crm.fcrm.doctype.erpnext_crm_settings.erpnext_crm_settings.get_customer_link',
      { crm_deal: page.doc.name },
    )
  } catch (error) {
    page.toast.error(
      error?.messages?.[0] ||
        __(
          'Error while fetching customer link from ERPNext. Check error log in ERPNext for more details',
        ),
    )
  }
}

export default {
  header: {
    create_quotation: {
      label: __('Create Quotation'),
      hidden: (page) => page.isNew || !page.state.canQuote,
      async run(page) {
        try {
          const url = await page.call(
            'crm.fcrm.doctype.erpnext_crm_settings.erpnext_crm_settings.get_quotation_url',
            { crm_deal: page.doc.name, organization: page.doc.organization },
          )
          if (url) page.openUrl(url)
          else page.toast.error(__('Error while creating quotation in ERPNext'))
        } catch (error) {
          page.toast.error(
            error?.messages?.[0] ||
              __(
                'Error while creating quotation in ERPNext. Check error log in ERPNext for more details',
              ),
          )
        }
      },
    },
    view_customer: {
      label: __('View Customer'),
      hidden: (page) => page.isNew || !page.state.customerUrl,
      run: (page) => page.openUrl(page.state.customerUrl),
    },
  },
  async onOpen(page) {
    if (page.isNew) return
    const enabled = await page.call('frappe.client.get_single_value', {
      doctype: 'ERPNext CRM Settings',
      field: 'enabled',
    })
    // each call sets its own item, so one failing leaves the other
    if (enabled)
      await Promise.allSettled([setCanQuote(page), setCustomerUrl(page)])
  },
}
