/*
 * The choice lists Ready offers after the steps, each edited in ListPiece.vue
 * and saved by crm.api.setup.save_choice_list. Saved rows come from
 * get_setup_status: { name, records, locked, fixed }, and type and color in an
 * `ordered` list. An ordered list's rows of the closed types end it: they are
 * not chips, and `ends` shows them on fixed rows.
 */
import { getChipsFromLabels, newChip } from './choiceList'

const CLOSED_TYPES = ['Won', 'Lost']

export const LISTS = {
  lead_statuses: {
    ordered: true,
    // the end statuses keep green, teal, red and purple, as save_choice_list does
    palette: [
      'gray',
      'orange',
      'blue',
      'yellow',
      'cyan',
      'violet',
      'pink',
      'amber',
    ],
    label: () => __('Lead statuses'),
    addLabel: () => __('Add status'),
    placeholder: () => __('Status name'),
    itemLabel: (index) => __('Lead status {0}', [index]),
    applyLabel: () => __('Apply lead statuses'),
    count: (count) =>
      count === 1 ? __('1 lead status') : __('{0} lead statuses', [count]),
    applied: () => __('Lead statuses applied'),
    updated: () => __('Lead statuses updated'),
    moved: (count) =>
      count === 1
        ? __('1 lead moved')
        : __('{0} leads moved', [count.toLocaleString()]),
    moveLine: ({ name, to, count }) =>
      count === 1
        ? __('1 lead in {0} moves to {1}', [name, to])
        : __('{0} leads in {1} move to {2}', [
            count.toLocaleString(),
            name,
            to,
          ]),
    ends: [
      {
        type: 'Won',
        label: () => __('Qualifies as'),
        tooltip: () => __('Converting a lead to a deal sets Qualified'),
      },
      {
        type: 'Lost',
        label: () => __('Drops as'),
        tooltip: () => __('A lead in these cannot become a deal'),
      },
    ],
    draft: ({ business }) =>
      `Draft lead statuses that fit my business, ${business}, in the lead statuses piece: the steps a lead goes through before it becomes a deal or drops out. Leave out Qualified, Converted, Unqualified and Junk: the piece keeps them.`,
  },
  lead_sources: {
    label: () => __('Lead sources'),
    addLabel: () => __('Add source'),
    placeholder: () => __('Source name'),
    itemLabel: (index) => __('Lead source {0}', [index]),
    applyLabel: () => __('Apply lead sources'),
    count: (count) =>
      count === 1 ? __('1 lead source') : __('{0} lead sources', [count]),
    applied: () => __('Lead sources applied'),
    updated: () => __('Lead sources updated'),
    draft: ({ business, channels }) =>
      `Draft lead sources that fit my business, ${business}, in the lead sources piece: where its leads come from.${channels ? ` Leads reach us by ${channels}.` : ''} Keep the rows the piece locks.`,
  },
  lost_reasons: {
    label: () => __('Lost reasons'),
    addLabel: () => __('Add reason'),
    placeholder: () => __('Reason'),
    itemLabel: (index) => __('Lost reason {0}', [index]),
    applyLabel: () => __('Apply lost reasons'),
    count: (count) =>
      count === 1 ? __('1 lost reason') : __('{0} lost reasons', [count]),
    applied: () => __('Lost reasons applied'),
    updated: () => __('Lost reasons updated'),
    draft: ({ business }) =>
      `Draft lost reasons that fit my business, ${business}, in the lost reasons piece: why a deal or lead is lost. Keep Other.`,
  },
}

export const LIST_KEYS = Object.keys(LISTS)

/* The saved rows of list `key`: { open, closed }; closed is empty in a list with no order. */
export function getSavedList(status, key) {
  const rows = status?.[key] ?? []
  if (!LISTS[key].ordered) return { open: rows, closed: [] }
  return {
    open: rows.filter((row) => !CLOSED_TYPES.includes(row.type)),
    closed: rows.filter((row) => CLOSED_TYPES.includes(row.type)),
  }
}

/* The saved list as the preview draws it (ListPiece's draft once it opens): open rows, then closed. */
export function getSavedRows(status, key) {
  const { open, closed } = getSavedList(status, key)
  return [
    ...open.map((row) => ({ label: row.name, color: row.color })),
    ...closed.map((row) => ({
      label: row.name,
      color: row.color,
      closed: true,
    })),
  ]
}

/* { name: { reason, fixed } } for the rows that cannot be removed. */
export function getLocks(open) {
  return Object.fromEntries(
    open
      .filter((row) => row.locked)
      .map((row) => [row.name, { reason: row.locked, fixed: row.fixed }]),
  )
}

/*
 * Labels Flow drafted or the user typed, as chips. A label naming a closed row
 * is left out (the list keeps it); a locked row the labels leave out comes back
 * at the end, as it cannot be removed.
 */
export function getListChips(labels, { open, closed }, shown = []) {
  const ends = new Set(closed.map((row) => row.name.toLowerCase()))
  const kept = labels.filter(
    (label) =>
      !ends.has(
        String(label ?? '')
          .trim()
          .toLowerCase(),
      ),
  )
  const chips = getChipsFromLabels(kept, open, shown)
  const names = new Set(chips.map((chip) => chip.name))
  const missing = open
    .filter((row) => row.locked && !names.has(row.name))
    .map(
      (row) =>
        shown.find((chip) => chip.name === row.name) ??
        newChip(row.name, row.name),
    )
  return [...chips, ...missing]
}

/* "Email, a website form and a spreadsheet": the lead channels picked under Leads. */
export function getChannelsLine(steps) {
  const names = {
    email: 'email',
    form: 'a website form',
    import: 'a spreadsheet import',
  }
  const picked = Object.keys(names).filter((key) => steps[key] === 'done')
  return picked.map((key) => names[key]).join(', ')
}

/* The Lists row's summary: each applied list's count, such as "8 lead statuses · 12 lead sources". */
export function getListsSummary(status, steps) {
  return LIST_KEYS.filter((key) => steps[key] === 'done')
    .map((key) => LISTS[key].count(status[key]?.length ?? 0))
    .join(' · ')
}
