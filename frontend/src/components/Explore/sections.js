const icons = {
  'Getting Started': 'lucide-rocket',
  'Core Records': 'lucide-handshake',
  'Capturing Leads': 'lucide-magnet',
  'Views & Reports': 'lucide-chart-column',
  Communication: 'lucide-messages-square',
  'Assignment & SLAs': 'lucide-timer',
  Automations: 'lucide-workflow',
  Integrations: 'lucide-blocks',
  Customization: 'lucide-sliders-horizontal',
  Settings: 'lucide-settings',
}
const order = Object.keys(icons)

export const sectionIcon = (section) => icons[section] || 'lucide-book-open'

/** The docs' sections as `{ name, icon, entries }`; ones CRM does not know yet come last. */
export function sectionsOf(entries) {
  const names = [
    ...new Set(entries.filter(isPage).map((entry) => entry.section)),
  ]
  const rank = (name) => order.indexOf(name) + 1 || order.length + 1
  return names
    .sort((a, b) => rank(a) - rank(b))
    .map((name) => ({
      name,
      icon: sectionIcon(name),
      entries: entries.filter((e) => isPage(e) && e.section === name),
    }))
}

export function isPage(entry) {
  return entry.kind === 'page'
}

/** Outside its section, "Introduction" says nothing. */
export function entryTitle(entry) {
  return entry.title === 'Introduction' && entry.section !== 'Getting Started'
    ? entry.section
    : entry.title
}

export function updatedOn(entry) {
  return new Date(`${entry.updated}T00:00`).toLocaleDateString(undefined, {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  })
}
