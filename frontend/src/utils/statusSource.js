const ICONS = {
  Email: 'lucide-mail',
  WhatsApp: 'lucide-message-circle',
  Call: 'lucide-phone',
  Manual: 'lucide-user',
}

/** What set a record's communication status: "Customer emailed", "Rishi Jain called", "Rishi Jain, by hand". */
export function describeStatusSource(source, userName) {
  if (!ICONS[source]) return null
  return {
    label: getLabel(source, userName),
    icon: ICONS[source],
    isByHand: source === 'Manual',
    isCustomer: isCustomerMessage(source, userName),
  }
}

/** An email or WhatsApp message with no CRM user behind it came from the customer. */
export function isCustomerMessage(source, user) {
  return ['Email', 'WhatsApp'].includes(source) && !user
}

function getLabel(source, userName) {
  if (source === 'Manual') return __('{0}, by hand', [userName])
  if (source === 'Call')
    return userName ? __('{0} called', [userName]) : __('A call from CRM')
  const who = userName || __('Customer')
  if (source === 'Email') return __('{0} emailed', [who])
  return __('{0} messaged on WhatsApp', [who])
}
