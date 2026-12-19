import { BRANCHES } from '../steps'
import { SAMPLE_LEADS, avatarUrl } from '@/components/Setup/setupPreviewData'

/*
 * What the preview's Leads list and team draw, from `setupPreview` alone.
 * `person(id)` turns a user id or an email into { name, image } (getPerson).
 */
const DRAFT_NAMES = [
  ['Ava Thompson', 'Globex'],
  ['Noah Patel', 'Initech'],
  ['Mia Rossi', 'Umbrella'],
]
const SAMPLE_SOURCES = ['email', 'form', 'import']

/**
 * The rows: the leads the pieces drafted (`draft` until saved); with none yet,
 * one draft row per picked channel, or a few draft rows while the owner rule
 * is open, so its owners show. Rows with no owner get one from the rule.
 */
export function getLeadRows(preview, { region, person }) {
  const rows = preview.leads.length
    ? preview.leads.map((lead, index) => ({
        ...toRow(lead, index, false),
        draft: Boolean(lead.draft),
      }))
    : getDraftRows(preview, region)
  const planned = getPlannedOwners(preview.owners)
  return rows.map((row, index) => {
    if (row.owner || !planned.length) {
      return { ...row, owner: row.owner ? person(row.owner) : null }
    }
    const owner = planned[index % planned.length]
    return { ...row, owner: person(owner), planned: true }
  })
}

/* Whether the Leads list has rows in this region: leads, or draft rows. */
export function hasLeadRows(preview, region) {
  return preview.leads.length > 0 || getDraftRows(preview, region).length > 0
}

/* The welcome window's sample CRM, as it looks once set up. */
export function getSampleRows() {
  return SAMPLE_LEADS.map((lead, index) => ({
    key: lead.name,
    name: lead.name,
    organization: lead.organization,
    source: getSourceLabel(SAMPLE_SOURCES[index % SAMPLE_SOURCES.length]),
    status: lead.status,
    owner: { name: nameOf(lead.owner), image: avatarUrl(lead.owner) },
  }))
}

/* Who a lead can go to: the user, then the people invited. */
export function getTeam(preview, me) {
  const invited = preview.invites
    .filter((invite) => invite.email && invite.email !== me.email)
    .map((invite) => ({
      key: invite.email,
      name: nameOf(invite.email),
      invited: true,
    }))
  return [{ key: me.email || 'me', name: me.name, image: me.image }, ...invited]
}

/* The owners the rule hands out in turn: everyone in the turns, one person, or nobody. */
export function getPlannedOwners(owners) {
  const users = owners?.users ?? []
  if (owners?.mode === 'turns') return users
  if (owners?.mode === 'one') return users.slice(0, 1)
  return []
}

/*
 * An owner to show: a loaded user by id or email, else someone invited (not a
 * user yet). An unknown id is never shown: getLabel resolves it.
 */
export function getPerson(id, users, getLabel) {
  const user = users?.find((entry) => entry.name === id || entry.email === id)
  if (user) return { name: getLabel(user.name), image: user.user_image }
  return { name: id.includes('@') ? nameOf(id) : getLabel(id) }
}

export function getSourceLabel(source) {
  const branch = BRANCHES.find((entry) => entry.key === source)
  return branch ? branch.label() : source || ''
}

/* "maya.rao@example.com" → "Maya.rao", as guided Setup's preview names invitees. */
export function nameOf(email) {
  const local = String(email || '').split('@')[0]
  return local.charAt(0).toUpperCase() + local.slice(1)
}

function getDraftRows(preview, region) {
  const sources = preview.channels.length
    ? preview.channels
    : region === 'owners'
      ? ['', '', '']
      : []
  return sources.map((source, index) =>
    toRow(
      {
        name: DRAFT_NAMES[index % DRAFT_NAMES.length][0],
        organization: DRAFT_NAMES[index % DRAFT_NAMES.length][1],
        source,
      },
      index,
      true,
    ),
  )
}

function toRow(lead, index, draft) {
  return {
    key: `${draft ? 'draft' : 'lead'}-${index}`,
    name: lead.name || '',
    organization: lead.organization || '',
    source: getSourceLabel(lead.source),
    status: lead.status || 'New',
    owner: lead.owner || null,
    draft,
  }
}
