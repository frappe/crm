import { getSavedStages } from '../pieces/stages'
import { getRecordTabs } from '@/utils/recordPage'

/*
 * The record page the `status` and `field` scenes draw: a sample lead or deal,
 * as CRM's record page draws it (RecordTabBar, the field kit's FormLayout, the
 * Link control), from these declarations and the open piece's draft. Nothing
 * here reads the site: the Links have no doctype, so they never search or read
 * a title.
 */

// the record page's tab order (crm_pages/doctypes/<doctype>/record.js TAB_ORDER)
const TAB_ORDER = [
  'activity',
  'emails',
  'details',
  'calls',
  'tasks',
  'notes',
  'attachments',
]

// Details' own fields, in the record's layout order (crm_pages/doctypes/*/layouts.json);
// `link` is the Link's placeholder as the real control words it, `list` the choice list
// (pieces/lists.js) a step edits for it
const FIELDS = {
  organization: { label: 'Organization', link: 'crm organization' },
  website: { label: 'Website', fieldtype: 'Data' },
  industry: { label: 'Industry', link: 'crm industry' },
  job_title: { label: 'Job Title', fieldtype: 'Data' },
  territory: { label: 'Territory', link: 'crm territory' },
  source: { label: 'Source', link: 'crm lead source', list: 'lead_sources' },
  annual_revenue: { label: 'Annual Revenue', fieldtype: 'Data' },
  lost_reason: {
    label: 'Lost Reason',
    link: 'crm lost reason',
    list: 'lost_reasons',
  },
  lost_notes: { label: 'Lost Notes', fieldtype: 'Small Text' },
}

export const RECORDS = {
  lead: {
    statusList: 'lead_statuses',
    statuses: (preview) => preview.lists.lead_statuses ?? [],
    doctype: 'CRM Lead',
    list: () => __('Leads'),
    route: 'Leads',
    title: 'Nina Patel',
    created: () => __('created this lead'),
    values: {
      organization: 'Globex',
      website: 'globex.com',
      industry: 'Software',
      job_title: 'Head of Sales',
    },
    // Details' first section in two columns, so every label and value reads in full
    sections: [
      {
        name: 'details_section',
        label: 'Details',
        columns: [
          ['organization', 'industry', 'website'],
          ['source', 'territory', 'job_title'],
        ],
      },
    ],
  },
  deal: {
    statuses: (preview) => preview.stages,
    doctype: 'CRM Deal',
    list: () => __('Deals'),
    route: 'Deals',
    title: 'Globex',
    created: () => __('created this deal'),
    values: {
      organization: 'Globex',
      website: 'globex.com',
      industry: 'Software',
      annual_revenue: '$120,000',
    },
    sections: [
      // the side panel's Lost Reason section, as Details draws a section
      {
        name: 'lost_reason_section',
        label: 'Lost Reason',
        columns: [['lost_reason'], ['lost_notes']],
      },
      {
        name: 'details_section',
        label: 'Details',
        columns: [
          ['organization', 'industry'],
          ['website', 'annual_revenue'],
        ],
      },
    ],
  },
}

/* The record page's tabs for a sample record that has emails and a call. */
export function getPreviewTabs() {
  const tabs = getRecordTabs({
    meta: { email_append_to: 1 },
    activities: [{ type: 'call' }],
    can: { task: true, note: true, upload: true },
    activityTabs: ['tasks', 'notes'],
  })
  return TAB_ORDER.map((value) => tabs.find((tab) => tab.value === value))
    .filter(Boolean)
    .map(({ value, label, iconLeft }) => ({ value, label, iconLeft }))
}

/**
 * The Details tab's kit layout. `open` is the field whose list is drawn open,
 * through `control`, on `choices` (the draft's rows).
 */
export function getDetailsLayout(record, { open, control, choices }) {
  const sections = record.sections.map((section) => ({
    name: section.name,
    label: section.label,
    hideLabel: !section.label,
    columns: section.columns.map((fieldnames) => ({
      fields: fieldnames.map((fieldname) =>
        getField(fieldname, fieldname === open && { control, choices }),
      ),
    })),
  }))
  return [{ name: 'details', sections }]
}

function getField(fieldname, opened) {
  const { label, link, fieldtype } = FIELDS[fieldname]
  const field = {
    fieldname,
    label: __(label),
    fieldtype: link ? 'Link' : fieldtype,
    // no doctype: the Link never searches the site or reads a title
    options: '',
    placeholder: link ? `Search ${link}` : '',
  }
  if (!opened) return field
  const options = opened.choices.map((choice) => ({
    label: choice.label,
    value: choice.label,
  }))
  return { ...field, ui: { component: opened.control, props: { options } } }
}

/* What the open list holds: the draft's rows, the first one picked. */
export function getPickedValues(record, { open, choices }) {
  return { ...record.values, [open]: choices[0]?.label ?? '' }
}

/**
 * What the record scene draws for the open step (`preview`, flowSetup's
 * setupPreview; `status`, get_setup_status): its record, what is held open,
 * the header's statuses (first one current), the open field's rows, and the
 * choice list the open menu shows (none for a deal's stages). A deal open on
 * Lost Reason is a lost deal, as CRM shows that field only then.
 */
export function getRecordScene(preview, status) {
  const key = preview.record || 'deal'
  const open = preview.region === 'status' ? 'status' : preview.field
  const record = RECORDS[key]
  const list = open === 'status' ? record.statusList : FIELDS[open]?.list
  const choices = (preview.lists[list] ?? []).filter((row) => !row.closed)
  const statuses =
    open === 'lost_reason' ? [getLostStage(status)] : record.statuses(preview)
  return { record: key, open, list, statuses, choices }
}

/* The Details fields a `field` scene can hold open. */
export function getSceneFields(record) {
  return RECORDS[record].sections.flatMap((section) => section.columns.flat())
}

function getLostStage(status) {
  const lost = getSavedStages(status).closed.find(
    (stage) => stage.type === 'Lost',
  )
  return lost
    ? { label: lost.name, color: lost.color }
    : { label: __('Lost'), color: 'red' }
}
