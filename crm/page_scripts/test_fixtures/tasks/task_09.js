// Task 9 on CRM Deal: Create quotation only for users who may create quotations.
export default {
  header: {
    create_quotation: {
      label: 'Create quotation',
      description: 'Shown only to users who may create quotations',
      hidden: (page) => !page.state.canQuote,
    },
  },
  async onOpen(page) {
    page.state.canQuote = await page.call(
      'crm.api.integrations.ui.can_create_quotations',
    )
  },
}
