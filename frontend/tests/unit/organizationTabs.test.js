import { describe, it, expect } from 'vitest'
import {
  getOrganizationTabFilters,
  normalizeOrganizationStatus,
  isValidOrganizationTab,
} from '@/utils/organizationTabs'

describe('organizationTabs utility', () => {
  describe('getOrganizationTabFilters', () => {
    it('returns empty filter for "all" tab', () => {
      expect(getOrganizationTabFilters('all')).toEqual({})
    })

    it('returns { status: "Active" } for "active" tab', () => {
      expect(getOrganizationTabFilters('active')).toEqual({ status: 'Active' })
    })

    it('returns { status: "Inactive" } for "inactive" tab', () => {
      expect(getOrganizationTabFilters('inactive')).toEqual({ status: 'Inactive' })
    })

    it('returns empty filter for undefined or unexpected tab', () => {
      expect(getOrganizationTabFilters(undefined)).toEqual({})
      expect(getOrganizationTabFilters(null)).toEqual({})
      expect(getOrganizationTabFilters('unknown')).toEqual({})
    })
  })

  describe('normalizeOrganizationStatus', () => {
    it('defaults empty, null, or undefined status to "Active"', () => {
      expect(normalizeOrganizationStatus(null)).toBe('Active')
      expect(normalizeOrganizationStatus(undefined)).toBe('Active')
      expect(normalizeOrganizationStatus('')).toBe('Active')
      expect(normalizeOrganizationStatus('   ')).toBe('Active')
    })

    it('normalizes "Inactive" case-insensitively', () => {
      expect(normalizeOrganizationStatus('Inactive')).toBe('Inactive')
      expect(normalizeOrganizationStatus('inactive')).toBe('Inactive')
      expect(normalizeOrganizationStatus(' INACTIVE ')).toBe('Inactive')
    })

    it('normalizes "Active" case-insensitively', () => {
      expect(normalizeOrganizationStatus('Active')).toBe('Active')
      expect(normalizeOrganizationStatus('active')).toBe('Active')
      expect(normalizeOrganizationStatus(' ACTIVE ')).toBe('Active')
    })

    it('preserves invalid or arbitrary status values without defaulting to Active', () => {
      expect(normalizeOrganizationStatus('Other')).toBe('Other')
      expect(normalizeOrganizationStatus('Pending')).toBe('Pending')
      expect(normalizeOrganizationStatus('Archived')).toBe('Archived')
      expect(normalizeOrganizationStatus('123')).toBe('123')
    })
  })

  describe('isValidOrganizationTab', () => {
    it('validates supported tabs correctly', () => {
      expect(isValidOrganizationTab('all')).toBe(true)
      expect(isValidOrganizationTab('active')).toBe(true)
      expect(isValidOrganizationTab('inactive')).toBe(true)
      expect(isValidOrganizationTab('dropped')).toBe(false)
      expect(isValidOrganizationTab('')).toBe(false)
      expect(isValidOrganizationTab(null)).toBe(false)
    })
  })
})
