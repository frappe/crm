// Task 6 on CRM Deal: no closed date before today.
export default {
  beforeSave(page) {
    const today = new Date().toISOString().slice(0, 10)
    if (page.doc.closed_date && page.doc.closed_date < today) {
      page.tabs.activate('details')
      throw page.fields.setError('closed_date', 'The closed date cannot be before today')
    }
  },
}
