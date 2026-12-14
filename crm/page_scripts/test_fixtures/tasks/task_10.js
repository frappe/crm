// Task 10 on CRM Deal: the Industry field lists the industries of the deal's territory.
export default {
  fields: {
    industry: {
      filters: (page) => (page.doc.territory ? { territory: page.doc.territory } : {}),
    },
  },
}
