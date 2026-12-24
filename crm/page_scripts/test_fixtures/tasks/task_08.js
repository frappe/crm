// Task 8 on CRM Organization: a Deals tab first, no Connections section.
export default {
  tabs: {
    deals: {
      label: 'Deals',
      icon: 'lucide-handshake',
      linkedList: { doctype: 'CRM Deal', fieldname: 'organization', label: 'Deal' },
    },
  },
  order: { tabs: ['deals'] },
  panelSections: {
    connections: { hidden: true },
  },
}
