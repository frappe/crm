import email from './email'
import form from './form'
import importStep from './import'
import pipeline from './pipeline'
import { getSampleDataLabel } from './sample_data'
import { getOwnersSummary } from './owners'
import { LISTS, getListsSummary } from '../pieces/lists'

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
      const parts = [email, form, importStep]
        .filter((entry) => steps[entry.key] === 'done')
        .map((entry) => (entry.short ?? entry.label)())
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
    summary: (status, steps) =>
      steps.owners === 'skipped' ? '' : getOwnersSummary(status),
  },
  {
    key: 'pipeline',
    label: () => __('Pipeline'),
    piece: 'pipeline',
    header: false,
    summary: (status, steps) => pipeline.result(status, steps),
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

function getLeadCountLabel(count) {
  return count === 1 ? __('1 lead') : __('{0} leads', [count.toLocaleString()])
}
