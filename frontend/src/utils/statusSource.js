const ICONS = {
  Email: 'lucide-mail',
  WhatsApp: 'lucide-message-circle',
  Call: 'lucide-phone',
  Manual: 'lucide-user',
}

/** What set a record's communication status, for the SLA section's "Set by" row. */
export function describeStatusSource(source, userName) {
  if (!ICONS[source]) return null
  return { label: getLabel(source, userName), icon: ICONS[source] }
}

function getLabel(source, userName) {
  if (source === 'Manual') return __('{0}, by hand', [userName])
  const who = userName || (source === 'Call' ? __('CRM') : __('Customer'))
  if (source === 'Email') return __('{0} by email', [who])
  if (source === 'WhatsApp') return __('{0} by WhatsApp', [who])
  return __('{0} by call', [who])
}
