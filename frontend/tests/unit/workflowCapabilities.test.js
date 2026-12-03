import { describe, expect, it } from 'vitest'
import { doctypePicker } from '../../src/components/Settings/WorkflowAutomations/workflowCapabilities'

describe('DocType picker', () => {
  it('searches only permitted document types for a non-admin', () => {
    expect(doctypePicker('create', false, { istable: 0 })).toEqual({
      query: 'crm.api.automation.permitted_doctype_query',
      filters: { ptype: 'create' },
    })
  })

  it('keeps the plain search and its filters for an admin', () => {
    expect(doctypePicker('read', true, { istable: 0 })).toEqual({
      query: '',
      filters: { istable: 0 },
    })
  })
})
