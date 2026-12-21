import { definePiece } from './pieceLoader'
import { isLinkLater } from './pieces/form/savedForm'
import { LISTS, getListsSummary } from './pieces/lists'

/*
 * The Flow-led setup's pieces, in the order CRM opens them. `key` is the step key
 * the server stores (`setup_steps`), `section` the header step it belongs to.
 * `ask` is what Flow says when the piece opens, `back` when it opens again after a
 * Change elsewhere, `change` when Change reopens it. A branch opens only when the
 * Channels piece picks it; one it leaves out is `off`. `ask` gets the setup status.
 * `todo` names the piece in Ready's "Still to do" list when it was put off.
 * An `extra` piece is not a setup step: Ready offers it as a pill, and Ready opens
 * again once it is done. `region` names what the live preview frames for the
 * piece, when that is not the piece's own key. `line` is an extra piece's result
 * line read back from get_setup_status, for its folded row after a reload.
 */
export const PIECES = [
  {
    // asked once in every run, before the first step: add sample data, or keep guided Setup's
    key: 'sample_data',
    section: 'sample_data',
    component: definePiece(() => import('./pieces/SampleDataPiece.vue'), {
      height: 80,
    }),
    ask: (status) =>
      hasSampleData(status)
        ? [
            __(
              'Your CRM already has sample data from guided Setup: leads, deals and their tasks. Keep it to look around with?',
            ),
          ]
        : [
            __(
              'Want sample data to look around with? I add 12 leads and 7 deals with their notes, tasks and calls. Remove it any time.',
            ),
          ],
    back: () => __('Back to the sample data.'),
  },
  {
    key: 'website',
    section: 'website',
    component: definePiece(() => import('./pieces/WebsitePiece.vue')),
    ask: () => [],
    back: () => __('Back to your website.'),
    change: () => __('Changing your company details.'),
  },
  {
    key: 'channels',
    section: 'leads',
    component: definePiece(() => import('./pieces/ChannelsPiece.vue')),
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
    todo: () => __('Connect your inbox'),
    component: definePiece(() => import('./pieces/EmailPiece.vue')),
    ask: () => [
      __(
        'Email: I file sales mail under the right lead, so nobody digs through inboxes. Connect your inbox below; passwords never go into this chat.',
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
    short: () => __('Form'),
    // kept a form of the site's own: linking it is what is left
    todo: () =>
      isLinkLater()
        ? __('Link your website form')
        : __('Put a form on your website'),
    // the first frame is the question: does the site have a form already?
    component: definePiece(() => import('./pieces/FormPiece.vue'), {
      height: 140,
    }),
    ask: () => [
      __(
        'Website form: a contact form on your site whose entries land in the CRM as leads.',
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
    short: () => __('Sheet'),
    component: definePiece(() => import('./pieces/ImportPiece.vue'), {
      height: 94,
    }),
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
    component: definePiece(() => import('./pieces/TeamPiece.vue'), {
      height: 134,
    }),
    todo: () => __('Invite your team'),
    ask: () => [__("Next, your team. Who sells with you? I'll invite them.")],
    back: () => __('Back to your team.'),
    change: () => __('Changing your team.'),
  },
  {
    key: 'owners',
    section: 'owners',
    component: definePiece(() => import('./pieces/OwnersPiece.vue')),
    ask: () => [__('Last, owners. Who should get new leads?')],
    back: () => __('Back to who gets new leads.'),
    change: () => __('Changing who gets new leads.'),
  },
  {
    key: 'pipeline',
    section: 'pipeline',
    extra: true,
    component: definePiece(() => import('./pieces/PipelinePiece.vue'), {
      height: 206,
    }),
    ask: () => [
      __(
        'Deal stages are the steps a deal moves through until you win or lose it. Here is a pipeline to start from. Change anything right here.',
      ),
    ],
    back: () => __('Back to your deal stages.'),
    change: () => __('Changing your deal stages.'),
  },
  {
    key: 'lead_statuses',
    section: 'lists',
    extra: true,
    label: () => __('Lead statuses'),
    component: definePiece(() => import('./pieces/ListPiece.vue'), {
      height: 330,
    }),
    ask: () => [
      __(
        'Lead statuses are the steps a lead goes through before it becomes a deal or drops out. Change anything right here.',
      ),
    ],
    back: () => __('Back to your lead statuses.'),
    change: () => __('Changing your lead statuses.'),
    line: (status) =>
      LISTS.lead_statuses.count(status.lead_statuses?.length ?? 0),
  },
  {
    key: 'lead_sources',
    section: 'lists',
    extra: true,
    label: () => __('Lead sources'),
    component: definePiece(() => import('./pieces/ListPiece.vue'), {
      height: 330,
    }),
    ask: () => [
      __(
        'Lead sources say where each lead came from, so you can see which channels bring business. Change anything right here.',
      ),
    ],
    back: () => __('Back to your lead sources.'),
    change: () => __('Changing your lead sources.'),
    line: (status) =>
      LISTS.lead_sources.count(status.lead_sources?.length ?? 0),
  },
  {
    key: 'lost_reasons',
    section: 'lists',
    extra: true,
    label: () => __('Lost reasons'),
    component: definePiece(() => import('./pieces/ListPiece.vue'), {
      height: 330,
    }),
    ask: () => [
      __(
        'When a deal is lost, your team picks why, so you can see what to fix. Change anything right here.',
      ),
    ],
    back: () => __('Back to your lost reasons.'),
    change: () => __('Changing your lost reasons.'),
    line: (status) =>
      LISTS.lost_reasons.count(status.lost_reasons?.length ?? 0),
  },
  {
    key: 'ready',
    section: 'ready',
    component: definePiece(() => import('./pieces/ReadyPiece.vue'), {
      height: 112,
    }),
    // the piece says it: the folded step rows above it are the summary
    ask: () => [],
    back: () => __('Back to the end of setup.'),
    // once deal stages are set, Ready shows them on a deal
    region: (steps) => (steps.pipeline === 'done' ? 'deal_status' : 'ready'),
  },
]

/*
 * The header steps. Change on a done step reopens `piece`. `summary` is the
 * step's folded line, read back from get_setup_status, so it holds after a reload;
 * it stays short, so it fits the row at 1280. `leadCount` is null until Ready loads it.
 * A section with `header: false` has a folded row but no header step. `isBusy` puts a
 * spinner after the summary; `retry` puts Try again on the row when its `when` holds.
 * A section of `anyDone` pieces (Ready's lists) is done once any of them is done.
 */
export const SECTIONS = [
  {
    key: 'sample_data',
    label: () => __('Samples'),
    piece: 'sample_data',
    header: false,
    // drawn from the live state: the job adds it in the background, Ready can remove it
    summary: (status) => getSampleDataLabel(status),
    isBusy: (status) => status.sample_data === 'creating',
    retry: {
      when: (status) => status.sample_data === 'failed',
      run: (setup) => setup.addSampleData(),
    },
  },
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
    summary: (status, steps, { leadCount } = {}) => {
      const parts = BRANCHES.filter((entry) => steps[entry.key] === 'done').map(
        (entry) => (entry.short ?? entry.label)(),
      )
      if (leadCount) parts.push(getLeadCountLabel(leadCount))
      return parts.join(' · ')
    },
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
  {
    key: 'pipeline',
    label: () => __('Pipeline'),
    piece: 'pipeline',
    header: false,
    // Won and Lost count, as on the board
    summary: (status) => {
      const line = __('{0} deal stages', [status.deal_stages?.length ?? 0])
      return status.currency ? `${line} · ${status.currency}` : line
    },
  },
  {
    key: 'lists',
    label: () => __('Lists'),
    piece: 'lead_statuses',
    header: false,
    anyDone: true,
    // Won and Lost lead statuses count, as on the board
    summary: getListsSummary,
  },
  { key: 'ready', label: () => __('Ready') },
]

export const BRANCHES = PIECES.filter((entry) => entry.branch)

/*
 * What Ready offers next, as pills: { key, icon, label, isDone(setup), open(setup) }.
 * Show me around, WhatsApp and Calls come with their follow-up tickets.
 */
export const NEXT = [
  {
    key: 'pipeline',
    icon: 'lucide-kanban',
    label: () => __('Deal stages'),
    isDone: (setup) => setup.state.steps.pipeline === 'done',
    open: (setup) => setup.openExtra('pipeline'),
  },
  ...[
    ['lead_statuses', 'lucide-circle-dot'],
    ['lead_sources', 'lucide-inbox'],
    ['lost_reasons', 'lucide-thumbs-down'],
  ].map(([key, icon]) => ({
    key,
    icon,
    label: LISTS[key].label,
    isDone: (setup) => setup.state.steps[key] === 'done',
    open: (setup) => setup.openExtra(key),
  })),
]

/* Sample data is in, or on its way (guided Setup queues it). */
export function hasSampleData(status) {
  return ['ready', 'creating'].includes(status?.sample_data)
}

/* "12 leads, 7 deals" while sample data is in; what is happening to it otherwise. */
export function getSampleDataLabel(status) {
  if (status.sample_data === 'creating') return __('Adding sample data')
  if (status.sample_data === 'failed') return __('Could not add sample data')
  if (status.sample_data !== 'ready') return __('No sample data')
  const { leads = 0, deals = 0 } = status.sample_records ?? {}
  const leadsLabel = leads === 1 ? __('1 lead') : __('{0} leads', [leads])
  const dealsLabel = deals === 1 ? __('1 deal') : __('{0} deals', [deals])
  return `${leadsLabel}, ${dealsLabel}`
}

function getLeadCountLabel(count) {
  return count === 1 ? __('1 lead') : __('{0} leads', [count.toLocaleString()])
}

export function getPiece(key) {
  return PIECES.find((entry) => entry.key === key)
}

export function getSection(key) {
  return SECTIONS.find((entry) => entry.key === key)
}

/* The first setup step with no stored status; Ready when every step has one. */
export function getNextPieceKey(steps) {
  return (
    PIECES.find(
      (entry) => entry.key !== 'ready' && !entry.extra && !steps[entry.key],
    )?.key ?? 'ready'
  )
}

/* A piece of a step with several (Channels and the lead channels): its result line can be redone. */
export function isSubStep(key) {
  const section = getPiece(key)?.section
  return PIECES.filter((entry) => entry.section === section).length > 1
}

/* A section is done once each of its pieces is done or skipped; an `anyDone` one once any is done. */
export function isSectionDone(section, steps) {
  if (section === 'ready') return false
  const pieces = PIECES.filter((entry) => entry.section === section)
  if (getSection(section)?.anyDone)
    return pieces.some((entry) => steps[entry.key] === 'done')
  return pieces.every((entry) => steps[entry.key])
}
