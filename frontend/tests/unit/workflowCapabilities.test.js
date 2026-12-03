import { describe, expect, it } from 'vitest'
import { permittedDoctypeFilters } from '../../src/components/Settings/WorkflowAutomations/workflowCapabilities'

describe('DocType picker filters', () => {
  it('limits the picker to the permitted document types', () => {
    expect(permittedDoctypeFilters({ istable: 0 }, ['CRM Lead'])).toEqual({
      istable: 0,
      name: ['in', ['CRM Lead']],
    })
  })

  it('offers nothing when no document type is permitted', () => {
    expect(permittedDoctypeFilters({}, [])).toEqual({ name: ['in', []] })
  })

  it('leaves the filters alone until the permitted list is known', () => {
    expect(permittedDoctypeFilters({ istable: 0 }, null)).toEqual({
      istable: 0,
    })
  })
})
