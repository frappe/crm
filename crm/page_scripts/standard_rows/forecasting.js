// Forecasting Script on CRM Deal: a new status sets the deal's probability to the status's probability.
export default {
  fields: {
    status: {
      async onChange(page, value) {
        const status = await page.call('frappe.client.get_value', {
          doctype: 'CRM Deal Status',
          fieldname: 'probability',
          filters: { name: value },
        })
        if (status) page.doc.probability = status.probability ?? 0
      },
    },
  },
}
