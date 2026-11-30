/**
 * Pure helpers for CRM Organizations tab management, status filtering, and revenue formatting.
 */

export function getOrganizationTabFilters(tab) {
  if (tab === 'active') {
    return {
      status: 'Active',
    }
  }
  if (tab === 'inactive') {
    return {
      status: 'Inactive',
    }
  }
  return {}
}

export function normalizeOrganizationStatus(status) {
  if (status == null) return 'Active'
  const trimmed = String(status).trim()
  if (!trimmed) return 'Active'
  const lower = trimmed.toLowerCase()
  if (lower === 'active') return 'Active'
  if (lower === 'inactive') return 'Inactive'
  return trimmed
}

export function isValidOrganizationTab(tab) {
  return ['all', 'active', 'inactive'].includes(tab)
}
