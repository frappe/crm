// Task 4 on CRM Deal: conditions on a tab and on fields.
const isLost = (page) => page.doc.status === 'Lost'

export default {
  tabs: {
    emails: { hidden: isLost },
  },
  fields: {
    lost_reason: { reqd: isLost, hidden: (page) => !isLost(page) },
    lost_notes: { hidden: (page) => !isLost(page) },
  },
}
