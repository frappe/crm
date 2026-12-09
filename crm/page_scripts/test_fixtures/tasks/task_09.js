// Task 9 on CRM Deal: Create quotation only for users who may create quotations.
export default {
  header: {
    create_quotation: {
      label: 'Create quotation',
      description: 'Shown only to users who may create quotations',
      hidden: (page) => !page.state.canQuote,
      run: (page) => page.toast.info('A quotation would be created here'),
    },
  },
  async onOpen(page) {
    page.state.canQuote = await page.call(
      'crm.fcrm.doctype.erpnext_crm_settings.erpnext_crm_settings.can_create_quotations',
    )
  },
}
