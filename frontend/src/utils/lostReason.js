// The lost reason a Lost status needs, as crm_lead.py and crm_deal.py check it.

/** Whether a record already says why it was lost: a reason, and notes when it is Other. */
export function hasLostReason(doc) {
  return Boolean(
    doc?.lost_reason && (doc.lost_reason !== 'Other' || doc.lost_notes),
  )
}

/** Why this reason and notes cannot be saved, or '' when they can. */
export function getLostReasonError(reason, notes) {
  if (!reason) return __('Lost Reason is required')
  if (reason === 'Other' && !notes) {
    return __('Lost Notes are required when Lost Reason is "Other"')
  }
  return ''
}
