import { describe, expect, it } from 'vitest'
import { searchExplore } from '@/utils/exploreSearch'

const entries = [
  {
    id: 'pipeline',
    title: 'Leads and deals',
    summary: 'Manage opportunities.',
    keywords: ['lead', 'pipeline'],
  },
  {
    id: 'sla',
    title: 'Service level agreements',
    summary: 'Set response deadlines.',
    keywords: ['leads followed up within a day', 'priority'],
  },
  {
    id: 'workflow',
    title: 'Workflow Automations',
    summary: 'Send follow-up reminders.',
    keywords: ["remind me when a lead hasn't replied"],
  },
]

describe('Explore CRM search', () => {
  it('ranks a task match above a feature sharing a generic word', () => {
    expect(
      searchExplore(entries, 'I want every lead followed up within a day')[0]
        .id,
    ).toBe('sla')
    expect(
      searchExplore(entries, 'remind me when a lead hasn’t replied')[0].id,
    ).toBe('workflow')
  })

  it('matches partial titles and preserves the catalog order when cleared', () => {
    expect(searchExplore(entries, 'WORKFLOW autom')[0].id).toBe('workflow')
    expect(searchExplore(entries, '   ')).toEqual(entries)
    expect(searchExplore(entries, 'inventory')).toEqual([])
  })
})
