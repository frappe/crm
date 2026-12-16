const icons = {
  pipeline: 'lucide-kanban',
  communication: 'lucide-messages-square',
  automation: 'lucide-workflow',
  reporting: 'lucide-chart-column',
  integrations: 'lucide-blocks',
  customization: 'lucide-sliders-horizontal',
}

export const topicKeys = Object.keys(icons)

export function topicLabel(topic) {
  const labels = {
    pipeline: __('Pipeline'),
    communication: __('Communication'),
    automation: __('Automation & rules'),
    reporting: __('Views & reporting'),
    integrations: __('Integrations'),
    customization: __('Customization'),
  }
  return labels[topic] || ''
}

export function entryIcon(entry) {
  if (entry.kind === 'guide') return 'lucide-book-open'
  if (entry.kind === 'release') return 'lucide-sparkles'
  return icons[entry.topic] || 'lucide-compass'
}

export function entryLabel(entry) {
  if (entry.kind === 'guide') return __('Guide')
  if (entry.kind === 'release') return __('Release {0}', [entry.since])
  return topicLabel(entry.topic)
}
