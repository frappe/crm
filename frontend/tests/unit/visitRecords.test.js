import {
  buildVisitQuery,
  buildVisitRowLinks,
  formatDateTimeForFrappe,
  formatVisitDetail,
  getLocalTodayDate,
  isSameVisitFilters,
  parseVisitQuery,
  shouldReloadVisitRecords,
} from '@/utils/visitRecords'

describe('visitRecords utils', () => {
  it('parses and builds URL query filters while omitting blank values', () => {
    const parsed = parseVisitQuery({
      q: '  高低温 ',
      kind: ['拜访', '电话'],
      from: '2026-11-01',
      to: '',
      organization: 'ORG-0001',
    })

    expect(parsed).toEqual({
      keyword: '高低温',
      kind: '拜访',
      fromDate: '2026-11-01',
      toDate: '',
      organization: 'ORG-0001',
    })

    expect(buildVisitQuery(parsed)).toEqual({
      q: '高低温',
      kind: '拜访',
      from: '2026-11-01',
      organization: 'ORG-0001',
    })
  })

  it('compares filter states ignoring surrounding whitespace', () => {
    expect(
      isSameVisitFilters(
        { keyword: ' 测试 ', kind: '电话', fromDate: '', toDate: '' },
        { keyword: '测试', kind: '电话', organization: '' },
      ),
    ).toBe(true)

    expect(
      isSameVisitFilters(
        { keyword: '测试', kind: '电话' },
        { keyword: '测试', kind: '拜访' },
      ),
    ).toBe(false)
  })

  it('reloads only when the query brings filters different from the page', () => {
    const applied = {
      keyword: ' 高低温 ',
      kind: '拜访',
      fromDate: '2026-12-01',
      toDate: '',
      organization: 'ORG-0001',
    }

    // applyFilters() writes its own filters to the URL: the query watch must
    // stay quiet so the explicit load() is the only request.
    expect(shouldReloadVisitRecords(buildVisitQuery(applied), applied)).toBe(
      false,
    )

    // Browser back/forward to another filter state: the query watch is the
    // only load path and must fire once.
    expect(shouldReloadVisitRecords({ q: '报价' }, applied)).toBe(true)
    expect(
      shouldReloadVisitRecords({ kind: '电话' }, { ...applied, kind: '拜访' }),
    ).toBe(true)
  })

  it('resolves clickable routes for follow-up rows and skips contact route for call logs', () => {
    expect(
      buildVisitRowLinks({
        source: 'follow_up',
        organization: 'ORG-0001',
        contact: 'CONT-0001',
        deal: 'DEAL-0001',
      }),
    ).toEqual({
      organization: {
        name: 'Organization',
        params: { organizationId: 'ORG-0001' },
      },
      contact: { name: 'Contact', params: { contactId: 'CONT-0001' } },
      deal: { name: 'Deal', params: { dealId: 'DEAL-0001' } },
    })

    expect(
      buildVisitRowLinks({
        source: 'call_log',
        organization: 'ORG-0001',
        contact: '+8613800138000',
        deal: null,
      }),
    ).toEqual({
      organization: {
        name: 'Organization',
        params: { organizationId: 'ORG-0001' },
      },
      contact: null,
      deal: null,
    })
  })

  it('formats escaped HTML follow-up content back into plain multiline text', () => {
    expect(
      formatVisitDetail('第一行 &amp; 报价 &lt;10万&gt;<br>第二行<br />第三行'),
    ).toBe('第一行 & 报价 <10万>\n第二行\n第三行')
    expect(formatVisitDetail('')).toBe('')
  })

  it('normalizes datetime-local input and local date strings', () => {
    expect(formatDateTimeForFrappe('2026-12-01T14:30')).toBe(
      '2026-12-01 14:30:00',
    )
    expect(formatDateTimeForFrappe('2026-12-01T14:30:45')).toBe(
      '2026-12-01 14:30:45',
    )
    expect(formatDateTimeForFrappe('')).toBe('')
    expect(getLocalTodayDate(new Date(2026, 11, 1, 9, 0, 0))).toBe('2026-12-01')
  })
})
