import { describe, expect, it } from 'vitest'
import { splitLeadSla } from '@/utils/pageExtensions'

const sla = { name: 'sla' }
const connections = { name: 'connections' }
const details = { name: 'details' }

describe('splitLeadSla', () => {
  it('moves a leading SLA section next to the people rows', () => {
    const { leadSla, rest } = splitLeadSla([sla, connections, details])
    expect(leadSla).toBe(sla)
    expect(rest).toEqual([connections, details])
  })

  it('leaves an SLA a script moved down among the sections', () => {
    const sections = [connections, sla, details]
    expect(splitLeadSla(sections)).toEqual({ leadSla: null, rest: sections })
  })

  it('leaves an SLA a script hides to the sections, which hide it', () => {
    const sections = [sla, connections]
    const overrides = { sla: { hidden: true } }
    expect(splitLeadSla(sections, overrides)).toEqual({
      leadSla: null,
      rest: sections,
    })
  })

  it('keeps sections that are still loading', () => {
    expect(splitLeadSla(null)).toEqual({ leadSla: null, rest: null })
  })
})
