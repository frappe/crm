import { defineAsyncComponent } from 'vue'

/*
 * The Flow-led setup's pieces, in the order CRM opens them. `key` is the step key
 * the server stores (`setup_steps`), `section` the header step it belongs to.
 * `ask` is what Flow says when the piece opens, `back` when it opens again after a
 * Change elsewhere, `change` when Change reopens it. A branch opens only when the
 * Channels piece picks it.
 */
export const PIECES = [
  {
    key: 'website',
    section: 'website',
    component: defineAsyncComponent(() => import('./pieces/WebsitePiece.vue')),
    ask: () => [],
    back: () => __('Back to your website.'),
    change: () => __('Changing your company details.'),
  },
  {
    key: 'channels',
    section: 'leads',
    component: defineAsyncComponent(() => import('./pieces/ChannelsPiece.vue')),
    ask: () => [
      __(
        'Now, leads. A lead is anyone who might buy from you. The CRM keeps each one with its emails, calls and notes.',
      ),
      __('How do leads reach you today? Pick all that apply.'),
    ],
    back: () => __('Back to how leads reach you.'),
    change: () => __('Changing how leads come in. Leads already added stay.'),
  },
  {
    key: 'email',
    section: 'leads',
    branch: true,
    label: () => __('Email'),
    component: defineAsyncComponent(() => import('./pieces/EmailPiece.vue')),
    ask: () => [
      __(
        'Email: I file sales mail under the right lead, so nobody digs through inboxes. Sign in with your mail provider; I never ask for a password here.',
      ),
    ],
    back: () => __('Back to your inbox.'),
    change: () => __('Changing your inbox.'),
  },
  {
    key: 'form',
    section: 'leads',
    branch: true,
    label: () => __('Website form'),
    component: defineAsyncComponent(() => import('./pieces/FormPiece.vue')),
    ask: () => [
      __(
        'Website form: a contact form whose entries land as leads. Pick its fields.',
      ),
    ],
    back: () => __('Back to your web form.'),
    change: () => __('Changing your web form.'),
  },
  {
    key: 'import',
    section: 'leads',
    branch: true,
    label: () => __('Spreadsheet'),
    component: defineAsyncComponent(() => import('./pieces/ImportPiece.vue')),
    ask: () => [
      __(
        'Spreadsheet: I read the file and match its columns to CRM fields. Drop it here.',
      ),
    ],
    back: () => __('Back to your sheet.'),
    change: () => __('Changing your import.'),
  },
  {
    key: 'team',
    section: 'team',
    component: defineAsyncComponent(() => import('./pieces/TeamPiece.vue')),
    ask: () => [__("Next, your team. Who sells with you? I'll invite them.")],
    back: () => __('Back to your team.'),
    change: () => __('Changing your team.'),
  },
  {
    key: 'owners',
    section: 'owners',
    component: defineAsyncComponent(() => import('./pieces/OwnersPiece.vue')),
    ask: () => [__('Last, owners. Who should get new leads?')],
    back: () => __('Back to who gets new leads.'),
    change: () => __('Changing who gets new leads.'),
  },
  {
    key: 'ready',
    section: 'ready',
    component: defineAsyncComponent(() => import('./pieces/ReadyPiece.vue')),
    ask: () => [__('Your CRM is ready.')],
    back: () => __('Back to the end of setup.'),
  },
]

/*
 * The header steps. Change on a done step reopens `piece`. `summary` is the
 * step's folded line, read back from get_setup_status, so it holds after a reload.
 */
export const SECTIONS = [
  {
    key: 'website',
    label: () => __('Website'),
    piece: 'website',
    summary: (status, steps) =>
      steps.website === 'skipped'
        ? __('No website')
        : status.brand?.brand_name || '',
  },
  {
    key: 'leads',
    label: () => __('Leads'),
    piece: 'channels',
    summary: (status, steps) =>
      BRANCHES.filter((entry) => steps[entry.key] === 'done')
        .map((entry) => entry.label())
        .join(' · '),
  },
  {
    key: 'team',
    label: () => __('Team'),
    piece: 'team',
    summary: (status) => {
      const count = status.invitations?.length ?? 0
      if (!count) return __('Just you for now')
      return count === 1 ? __('1 invite') : __('{0} invites', [count])
    },
  },
  {
    key: 'owners',
    label: () => __('Owners'),
    piece: 'owners',
    summary: (status, steps) => {
      if (steps.owners === 'skipped') return ''
      // people invited count too: they join the rule when they accept
      const picked = (rule) =>
        (rule.disabled ? 0 : rule.users?.length ?? 0) +
        (status.invitations ?? []).filter(
          (invite) => invite.lead_owner_rule === rule.name,
        ).length
      const rules = (status.lead_owner_rules ?? []).filter(picked)
      // setup's own rule first: other rules on leads may be on too
      const rule = rules.find((entry) => entry.name === 'New leads') ?? rules[0]
      if (!rule) return ''
      const count = picked(rule)
      return count === 1
        ? __('New leads go to one person')
        : __('{0} people take turns', [count])
    },
  },
  { key: 'ready', label: () => __('Ready') },
]

export const BRANCHES = PIECES.filter((entry) => entry.branch)

export function getPiece(key) {
  return PIECES.find((entry) => entry.key === key)
}

export function getSection(key) {
  return SECTIONS.find((entry) => entry.key === key)
}

/* The first piece with no stored status; Ready when every step has one. */
export function getNextPieceKey(steps) {
  return (
    PIECES.find((entry) => entry.key !== 'ready' && !steps[entry.key])?.key ??
    'ready'
  )
}

/* A section is done once each of its pieces is done or skipped. */
export function isSectionDone(section, steps) {
  if (section === 'ready') return false
  return PIECES.filter((entry) => entry.section === section).every(
    (entry) => steps[entry.key],
  )
}
