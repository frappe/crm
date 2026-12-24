import { describe, expect, it } from 'vitest'
import { interpolateTemplate } from '@/utils'

const doc = { first_name: 'Slade', annual_revenue: 0, job_title: null }

describe('interpolateTemplate', () => {
  it('fills a field by its name or with the doc. prefix desk uses', () => {
    expect(interpolateTemplate('<b>{{ first_name }}</b>', doc)).toBe(
      '<b>Slade</b>',
    )
    expect(interpolateTemplate('Hi {{doc.first_name}}!', doc)).toBe('Hi Slade!')
  })

  it('shows 0, and nothing for an empty or unknown field', () => {
    expect(interpolateTemplate('{{ doc.annual_revenue }}', doc)).toBe('0')
    expect(interpolateTemplate('[{{ doc.job_title }}{{ nope }}]', doc)).toBe(
      '[]',
    )
  })

  it('leaves anything else as it is', () => {
    const template = '{{ doc.first_name + 1 }} {% if doc.first_name %}'
    expect(interpolateTemplate(template, doc)).toBe(template)
  })
})
