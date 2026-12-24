// Task 2 on CRM Deal: Recalculate calls a method and writes probability.
export default {
  header: {
    recalculate: {
      label: 'Recalculate',
      description: 'Sets the probability from the deal status',
      async run(page) {
        const result = await page.call('frappe.client.get_value', {
          doctype: 'CRM Deal Status',
          fieldname: 'probability',
          filters: { name: page.doc.status },
        })
        page.doc.probability = result?.probability || 0
      },
    },
  },
}
