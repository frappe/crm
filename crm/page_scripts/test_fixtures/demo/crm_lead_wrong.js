// Deliberately wrong, on CRM Lead: an unknown key, an unknown tab, an unknown
// side panel section, an unknown property and an unknown page command.
export default {
  heading: { a: { label: 'A' } },
  tabs: { email: { hidden: true } },
  panelSections: { details: { hidden: true } },
  fields: { lead_name: { required: true } },
  onOpen(page) {
    page.goto('somewhere')
  },
}
