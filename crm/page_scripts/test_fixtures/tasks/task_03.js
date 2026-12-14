// Task 3 on CRM Deal: a quick action that asks for the lost reason, then saves as Lost.
export default {
  quickActions: {
    mark_lost: {
      label: 'Mark as lost',
      icon: 'lucide-circle-x',
      description: 'Asks for the lost reason and notes, then saves the deal as Lost',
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
}
