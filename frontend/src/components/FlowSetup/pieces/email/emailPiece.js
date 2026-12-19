// the most senders one create_leads_from_senders call takes
export const CANDIDATE_LIMIT = 100
// rows the tick list shows before "Show N more"
export const SHORT_LIST = 8
export const POLL_EVERY = 3000
export const POLL_FOR = 60000

// Google and Microsoft first, as the prototype has them; the rest after, in the site's order
const ONE_CLICK_ORDER = ['GMail', 'Outlook.com']
const ONE_CLICK_LABELS = {
  GMail: () => __('Continue with Google'),
  'Outlook.com': () => __('Continue with Microsoft'),
}

// the one-click service as CRM's own form (crm.api.settings.create_email_account) names it
const FORM_SERVICES = {
  GMail: 'GMail',
  'Outlook.com': 'Outlook',
  'Yahoo Mail': 'Yahoo',
  'Yandex.Mail': 'Yandex',
}

// a sign-in's `email_oauth_provider`, as the Email Account service it adds
export const SIGN_IN_SERVICES = {
  google: 'GMail',
  microsoft: 'Outlook.com',
  yahoo: 'Yahoo Mail',
  yandex: 'Yandex.Mail',
}

/* One button per service `get_one_click_services` offers: the first is the solid one. */
export function getOneClickButtons(oneClick) {
  const services = Object.keys(oneClick ?? {}).sort((a, b) => rank(a) - rank(b))
  return services.map((service, index) => ({
    service,
    label:
      ONE_CLICK_LABELS[service]?.() ??
      __('Continue with {0}', [oneClick[service].label]),
    provider: oneClick[service].label,
    variant: index ? 'ghost' : 'solid',
    formService: FORM_SERVICES[service] ?? '',
  }))
}

function rank(service) {
  const at = ONE_CLICK_ORDER.indexOf(service)
  return at === -1 ? ONE_CLICK_ORDER.length : at
}

/* The inbox the piece reads: the first account that receives mail. */
export function getInboxAccount(accounts) {
  return (accounts ?? []).find((account) => account.enable_incoming) ?? null
}

/* The account a sign-in just added: its mailbox, else the newest that receives (the list is newest first). */
export function findSignedInAccount(accounts, mailbox) {
  const address = mailbox?.toLowerCase()
  if (address) {
    return (
      accounts.find((account) => account.email_id?.toLowerCase() === address) ??
      null
    )
  }
  return getInboxAccount(accounts)
}

/* A candidate's name in the list and the preview. */
export function getSenderName(candidate) {
  return candidate.sender_name || candidate.email
}

/* The picked candidates as the live preview's lead rows. */
export function getPreviewLeads(candidates, picked) {
  return candidates
    .filter((candidate) => picked[candidate.email])
    .map((candidate) => ({
      name: getSenderName(candidate),
      organization: '',
      source: 'email',
      status: 'New',
    }))
}

/* The preview's lead rows with this piece's own (source 'email') replaced by `mine`. */
export function mergePreviewLeads(leads, mine) {
  return [...leads.filter((lead) => lead.source !== 'email'), ...mine]
}

export function getPickedSenders(candidates, picked) {
  return candidates
    .filter((candidate) => picked[candidate.email])
    .map((candidate) => candidate.email)
}

/* Every candidate ticked or not, as the `picked` map. */
export function pickAll(candidates, value) {
  return Object.fromEntries(
    candidates.map((candidate) => [candidate.email, value]),
  )
}

export function getAddLabel(count) {
  if (!count) return __('Add leads')
  return count === 1 ? __('Add 1 lead') : __('Add {0} leads', [count])
}

/* The step's result line once the leads are saved. */
export function getDoneLine(count, autoLead) {
  if (!count) {
    return autoLead
      ? __('No leads added from email · new senders become leads')
      : __('No leads added from email')
  }
  if (count === 1) {
    return autoLead
      ? __('1 lead added from email · new senders become leads')
      : __('1 lead added from email')
  }
  return autoLead
    ? __('{0} leads added from email · new senders become leads', [count])
    : __('{0} leads added from email', [count])
}

/* The result line of a Change: what the inbox does now, or the leads it added. */
export function getChangeLine(email, count, autoLead) {
  if (count) return getDoneLine(count, autoLead)
  return autoLead
    ? __('Inbox {0} · new senders become leads', [email])
    : __('Inbox {0} · new senders stay out of leads', [email])
}

/* What the empty list says, following the switch. */
export function getEmptyLine(autoLead) {
  return autoLead
    ? __('No senders to add yet. New senders become leads from now on.')
    : __('No senders to add yet. New senders stay out of leads.')
}

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/

/*
 * As the kit's GmailForm: a personal Gmail address connects with an app password
 * (CRM's form), any other Google address signs in with Google. Null when not an address.
 */
export function getGmailKind(address) {
  const value = address?.trim() ?? ''
  if (value.length > 254 || !EMAIL.test(value)) return null
  return /@(gmail|googlemail)\.com$/i.test(value) ? 'personal' : 'company'
}
