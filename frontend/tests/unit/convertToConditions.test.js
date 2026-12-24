import { describe, expect, it } from 'vitest'

import { convertToConditions, validateConditions } from '@/utils'

const toPython = (conditions, fieldPrefix = 'doc') =>
  convertToConditions({ conditions, fieldPrefix })

describe('convertToConditions', () => {
  it('turns no rows into no condition', () => {
    expect(toPython([])).toBe('')
    expect(toPython(null)).toBe('')
  })

  it('compares numbers without quotes and quotes strings', () => {
    expect(toPython([['annual_revenue', '>=', 50000]])).toBe(
      'doc.annual_revenue >= 50000',
    )
    expect(toPython([['status', 'equals', 'New']])).toBe('doc.status == "New"')
    expect(toPython([['source', 'not equals', 'Website']])).toBe(
      'doc.source != "Website"',
    )
  })

  it('escapes double quotes inside a string value', () => {
    expect(toPython([['organization', '=', 'Acme "East"']])).toBe(
      'doc.organization == "Acme \\"East\\""',
    )
  })

  it('reads Yes and No as a check on the field', () => {
    expect(toPython([['converted', '=', 'Yes']])).toBe('doc.converted')
    expect(toPython([['converted', '=', 'No']])).toBe('not doc.converted')
    expect(toPython([['converted', '!=', 'Yes']])).toBe('not doc.converted')
  })

  it('reads set and not set as a check on the field', () => {
    expect(toPython([['email', 'is', 'set']])).toBe('doc.email')
    expect(toPython([['email', 'is', 'not set']])).toBe('not doc.email')
    expect(toPython([['email', 'is not', 'set']])).toBe('not doc.email')
  })

  it('guards in and not in against an empty field', () => {
    expect(toPython([['territory', 'in', 'India, Nepal']])).toBe(
      '(doc.territory and doc.territory in ["India", "Nepal"])',
    )
    expect(toPython([['territory', 'not in', ['India']]])).toBe(
      '(doc.territory and doc.territory not in ["India"])',
    )
  })

  it('reads like as a substring check', () => {
    expect(toPython([['lead_name', 'like', 'Corp']])).toBe(
      '(doc.lead_name and "Corp" in doc.lead_name)',
    )
  })

  // The server compares text: a date reads '2026-01-31', a datetime
  // '2026-01-31 18:30:00', and [:10] keeps the last day inside the range
  const january =
    '(doc.expected_closure_date and "2026-01-01" <= ("%s" % doc.expected_closure_date)[:10] <= "2026-01-31")'

  it('turns the [start, end] of the date range picker into both bounds', () => {
    expect(
      toPython([
        ['expected_closure_date', 'between', ['2026-01-01', '2026-01-31']],
      ]),
    ).toBe(january)
  })

  it('reads a between range saved as text the same way', () => {
    expect(
      toPython([
        ['expected_closure_date', 'between', '2026-01-01, 2026-01-31'],
      ]),
    ).toBe(january)
  })

  it('keeps a between range that was saved and loaded back', () => {
    const saved = JSON.stringify([
      ['expected_closure_date', 'between', ['2026-01-01', '2026-01-31']],
    ])
    expect(validateConditions(JSON.parse(saved))).toBe(true)
    expect(toPython(JSON.parse(saved))).toBe(january)
  })

  it('treats an empty value as an unset field', () => {
    expect(toPython([['deal_owner', '=', null]])).toBe('not doc.deal_owner')
    expect(toPython([['deal_owner', '!=', undefined]])).toBe('doc.deal_owner')
  })

  it('joins rows with their logical operator and brackets nested groups', () => {
    expect(
      toPython([
        ['status', '=', 'New'],
        'and',
        [['source', '=', 'Website'], 'Or', ['annual_revenue', '>', 1000]],
      ]),
    ).toBe(
      'doc.status == "New" and (doc.source == "Website" or doc.annual_revenue > 1000)',
    )
  })

  it('uses the bare field name without a prefix', () => {
    expect(convertToConditions({ conditions: [['status', '=', 'New']] })).toBe(
      'status == "New"',
    )
  })
})

describe('validateConditions', () => {
  it('accepts a complete row and rows joined by operators', () => {
    expect(validateConditions(['status', '=', 'New'])).toBe(true)
    expect(
      validateConditions([
        ['status', '=', 'New'],
        'and',
        [['source', '=', 'Website'], 'or', ['source', '=', 'Call']],
      ]),
    ).toBe(true)
  })

  it('rejects a row with a missing part', () => {
    expect(validateConditions(['status', '=', ''])).toBe(false)
    expect(validateConditions([['status', '', 'New']])).toBe(false)
  })

  describe('a between row', () => {
    const between = (value) =>
      validateConditions([['expected_closure_date', 'between', value]])

    it('is accepted with both dates', () => {
      expect(between(['2026-01-01', '2026-01-31'])).toBe(true)
      expect(between('2026-01-01,2026-01-31')).toBe(true)
    })

    it('is rejected when the picker was cleared', () => {
      expect(between([])).toBe(false)
      expect(between('')).toBe(false)
    })

    it('is rejected with only one date', () => {
      expect(between(['2026-01-01', ''])).toBe(false)
      expect(between(['2026-01-01', undefined])).toBe(false)
      expect(between([null, '2026-01-31'])).toBe(false)
      expect(between('2026-01-01')).toBe(false)
    })
  })

  it('rejects an operator at either end or two in a row', () => {
    const row = ['status', '=', 'New']
    expect(validateConditions(['and', row])).toBe(false)
    expect(validateConditions([row, 'or'])).toBe(false)
    expect(validateConditions([row, 'and', 'or', row])).toBe(false)
  })

  it('rejects no rows and values that are not rows', () => {
    expect(validateConditions([])).toBe(false)
    expect(validateConditions('status == "New"')).toBe(false)
    expect(validateConditions([['status', '=', 'New'], 'and', 'status'])).toBe(
      false,
    )
  })
})
