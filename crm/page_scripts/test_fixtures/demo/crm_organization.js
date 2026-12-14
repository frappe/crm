// Task 8 on CRM Organization: a Deals tab first, no Connections section.
// The bundled record.js already adds a Deals tab; this one patches it by name.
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
