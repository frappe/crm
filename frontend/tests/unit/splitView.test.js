import router from '@/router'
import { STANDARD_VIEW_TYPES } from '@/utils/doctypeRoutes'
import {
  getFullPageRoute,
  getListPageKey,
  getListPath,
  getPhoneSplitRedirect,
  getSplitRoute,
  getSplitCrumb,
  getSplitTransition,
  hasLinkedTabCounts,
  getStrayRecordRedirect,
  hasRecordChanged,
  supportsSplitView,
} from '@/utils/splitView'

const resolve = (path) => router.resolve(path)
const href = (location) => router.resolve(location).href

beforeEach(() => {
  window.doctype_slugs = {
    'site-visit': 'Site Visit',
    // Frappe's Dashboard doctype: its slug is the word of CRM's Dashboard page
    dashboard: 'Dashboard',
  }
})

describe('split view type', () => {
  it('is a standard view type', () => {
    expect(STANDARD_VIEW_TYPES).toContain('split')
  })

  it('is offered where a record page can fill the pane', () => {
    expect(supportsSplitView('CRM Lead')).toBe(true)
    expect(supportsSplitView('CRM Deal')).toBe(true)
    expect(supportsSplitView('Contact')).toBe(true)
    expect(supportsSplitView('CRM Organization')).toBe(true)
    // any doctype on the generic pages
    expect(supportsSplitView('Site Visit')).toBe(true)
  })

  it('is not offered by a built-in list with no record page of its own', () => {
    expect(supportsSplitView('CRM Task')).toBe(false)
    expect(supportsSplitView('FCRM Note')).toBe(false)
    expect(supportsSplitView('CRM Call Log')).toBe(false)
    expect(supportsSplitView('Data Import')).toBe(false)
    expect(supportsSplitView(null)).toBe(false)
  })
})

describe('split view routes', () => {
  it.each([
    ['/leads/view/split', 'Leads'],
    ['/deals/view/split', 'Deals'],
  ])('opens %s on the list page with no record', (path, name) => {
    const route = resolve(path)
    expect(route.name).toBe(name)
    expect(route.params).toEqual({ viewType: 'split', recordId: '' })
  })

  it('reads the open record from the path', () => {
    const name = 'a/b #?%'
    const route = resolve(`/leads/view/split/${encodeURIComponent(name)}`)
    expect(route.name).toBe('Leads')
    expect(route.params.recordId).toBe(name)
  })

  it('keeps the list alias and the record page', () => {
    expect(resolve('/leads').name).toBe('Leads')
    expect(resolve('/deals').name).toBe('Deals')
    expect(resolve('/leads/CRM-LEAD-0001').name).toBe('Lead')
    expect(resolve('/deals/CRM-DEAL-0001').name).toBe('Deal')
  })
})

describe('getSplitRoute', () => {
  it('opens a record in its split view', () => {
    expect(href(getSplitRoute('CRM Lead', 'CRM-LEAD-0001'))).toBe(
      '/crm/leads/view/split/CRM-LEAD-0001',
    )
    expect(href(getSplitRoute('CRM Deal', 'CRM-DEAL-0001'))).toBe(
      '/crm/deals/view/split/CRM-DEAL-0001',
    )
  })

  it('encodes the record name', () => {
    const route = resolve(getSplitRoute('CRM Lead', 'a/b #?%'))
    expect(route.params.recordId).toBe('a/b #?%')
    expect(route.href).toBe('/crm/leads/view/split/a%2Fb%20%23%3F%25')
  })

  it('keeps the query, so a saved view stays open', () => {
    expect(href(getSplitRoute('CRM Lead', 'L1', { view: '12' }))).toBe(
      '/crm/leads/view/split/L1?view=12',
    )
  })

  it('opens the split view with no record when no name is given', () => {
    expect(href(getSplitRoute('CRM Lead'))).toBe('/crm/leads/view/split')
  })

  it('is null for a doctype without a split view', () => {
    expect(getSplitRoute('CRM Task', 'T1')).toBeNull()
    expect(getSplitRoute('No Such Doctype', 'S1')).toBeNull()
  })
})

describe('getListPageKey', () => {
  it('ignores the open record in a split view', () => {
    const empty = getListPageKey(resolve('/leads/view/split'))
    expect(getListPageKey(resolve('/leads/view/split/L1'))).toBe(empty)
    expect(getListPageKey(resolve('/leads/view/split/a%2Fb#data'))).toBe(empty)
  })

  it('still tells split views apart by their query', () => {
    const saved = getListPageKey(resolve('/leads/view/split/L1?view=12'))
    expect(saved).toBe(getListPageKey(resolve('/leads/view/split/L2?view=12')))
    expect(saved).not.toBe(getListPageKey(resolve('/leads/view/split/L1')))
  })

  it('tells leads and deals apart', () => {
    expect(getListPageKey(resolve('/leads/view/split/X'))).not.toBe(
      getListPageKey(resolve('/deals/view/split/X')),
    )
  })

  it.each([
    '/leads/view/list',
    '/leads/view/kanban?view=3',
    '/leads/view/group_by#x',
    '/leads',
  ])('is the full path without the hash for %s', (path) => {
    const route = resolve(path)
    expect(getListPageKey(route)).toBe(route.fullPath.split('#')[0])
  })

  it('is the key of the Leads and Deals routes', () => {
    for (const name of ['Leads', 'Deals']) {
      const { meta } = router.getRoutes().find((route) => route.name === name)
      expect(meta.viewKey).toBe(getListPageKey)
    }
  })
})

describe('getStrayRecordRedirect', () => {
  it('drops a record from a view that is not split', () => {
    const to = resolve('/leads/view/kanban/L1?view=3#data')
    const redirect = getStrayRecordRedirect(to)
    expect(href(redirect)).toBe('/crm/leads/view/kanban?view=3#data')
    expect(redirect.replace).toBe(true)
  })

  it('leaves split views and plain lists alone', () => {
    expect(getStrayRecordRedirect(resolve('/leads/view/split/L1'))).toBeNull()
    expect(getStrayRecordRedirect(resolve('/leads/view/list'))).toBeNull()
    expect(getStrayRecordRedirect(resolve('/tasks/view/list'))).toBeNull()
  })
})

describe('split view tab hash', () => {
  it('keeps the open tab when another record opens', () => {
    const to = getSplitRoute('CRM Lead', 'L2', { view: 'V1' }, '#data')
    expect(href(to)).toBe('/crm/leads/view/split/L2?view=V1#data')
  })

  it('keeps the tab of a hash that points inside it', () => {
    expect(getSplitRoute('CRM Lead', 'L2', {}, '#notes/N1').hash).toBe('#notes')
  })

  it.each(['', '#search', '#settings/general'])(
    'carries no hash for "%s"',
    (hash) => {
      expect(getSplitRoute('CRM Deal', 'D1', {}, hash).hash).toBe('')
    },
  )
})

describe('split view record changes', () => {
  const saved = { modified: '2026-12-02 10:00:00', assignees: 'a@x.com' }

  it('ignores the first load of the record and of its assignees', () => {
    expect(hasRecordChanged({}, { modified: saved.modified })).toBe(false)
    expect(hasRecordChanged({ modified: saved.modified }, saved)).toBe(false)
  })

  it('reports a save', () => {
    const after = { ...saved, modified: '2026-12-02 10:05:00' }
    expect(hasRecordChanged(saved, after)).toBe(true)
  })

  it('reports a change of assignees, also to none', () => {
    expect(hasRecordChanged(saved, { ...saved, assignees: '' })).toBe(true)
  })

  it('reports nothing when the record is the same', () => {
    expect(hasRecordChanged(saved, { ...saved })).toBe(false)
  })
})

describe('getSplitTransition', () => {
  const split = (recordId) => ({
    name: 'Leads',
    params: { viewType: 'split', recordId },
  })
  const page = (leadId) => ({ name: 'Lead', params: { leadId } })

  it('expands from the pane to the same record page', () => {
    expect(getSplitTransition(page('L1'), split('L1'))).toBe('expand')
  })

  it('collapses from the record page back to its pane', () => {
    expect(getSplitTransition(split('L1'), page('L1'))).toBe('collapse')
  })

  it('ignores another record, an empty pane and other views', () => {
    expect(getSplitTransition(page('L2'), split('L1'))).toBe(null)
    expect(getSplitTransition(page('L1'), split(''))).toBe(null)
    expect(
      getSplitTransition(page('L1'), {
        name: 'Leads',
        params: { viewType: 'list' },
      }),
    ).toBe(null)
    expect(
      getSplitTransition(
        { name: 'Deal', params: { dealId: 'L1' } },
        split('L1'),
      ),
    ).toBe(null)
  })
})

describe('split view on the generic pages', () => {
  it.each([
    ['/contacts/view/split', 'Contacts'],
    ['/organizations/view/split/Acme%20Inc', 'Organizations'],
    ['/site-visit/view/split', 'Generic List'],
    ['/site-visit/view/split/SV-0001', 'Generic List'],
    ['/app/dashboard/view/split/Sales', 'Generic List'],
  ])('opens %s on its list page', (path, name) => {
    expect(resolve(path).name).toBe(name)
  })

  it('reads the open record of a generic doctype', () => {
    const route = resolve('/site-visit/view/split/a%2Fb%20c')
    expect(route.params).toEqual({
      slug: 'site-visit',
      viewType: 'split',
      recordId: 'a/b c',
    })
  })

  it('keeps the generic record page and its odd names', () => {
    expect(resolve('/site-visit/SV-0001').name).toBe('Generic Record')
    // the view type is required, so this is a record named "view"
    expect(resolve('/site-visit/view').name).toBe('Generic Record')
    expect(resolve('/site-visit/view/list').name).toBe('Generic List')
    expect(resolve('/site-visit').name).toBe('Generic List')
    expect(resolve('/contacts/C-1').name).toBe('Contact')
    expect(resolve('/contacts').name).toBe('Contacts')
  })

  it('routes to a record in a generic split view', () => {
    expect(href(getSplitRoute('Contact', 'C 1'))).toBe(
      '/crm/contacts/view/split/C%201',
    )
    expect(href(getSplitRoute('Site Visit', 'a/b', { view: '4' }, '#x'))).toBe(
      '/crm/site-visit/view/split/a%2Fb?view=4#x',
    )
    expect(href(getSplitRoute('Site Visit'))).toBe('/crm/site-visit/view/split')
    // a doctype whose slug is a page's word lives under /app/
    expect(href(getSplitRoute('Dashboard', 'Sales'))).toBe(
      '/crm/app/dashboard/view/split/Sales',
    )
  })

  it('routes from the pane to the record page', () => {
    const pane = resolve('/site-visit/view/split/a%2Fb?view=4#details')
    expect(href(getFullPageRoute('Site Visit', 'a/b', pane))).toBe(
      '/crm/site-visit/a%2Fb?view=4&viewType=split#details',
    )
    const contact = resolve('/contacts/view/split/C1')
    expect(href(getFullPageRoute('Contact', 'C1', contact))).toBe(
      '/crm/contacts/C1?viewType=split',
    )
  })

  it('keeps the list mounted while records change', () => {
    for (const base of ['/site-visit/view/split', '/contacts/view/split']) {
      const { meta } = resolve(base)
      const key = (path) => meta.viewKey(resolve(path))
      expect(key(`${base}/A`)).toBe(key(base))
      expect(key(`${base}/a%2Fb?status=Open#x`)).toBe(
        key(`${base}?status=Open`),
      )
      expect(key(`${base}/A?view=3`)).not.toBe(key(`${base}/A`))
    }
    expect(getListPath(resolve('/site-visit/view/list'))).toBe(
      '/site-visit/view/list',
    )
  })

  it('animates between a generic pane and its record page', () => {
    const pane = resolve('/site-visit/view/split/a%2Fb')
    expect(getSplitTransition(resolve('/site-visit/a%2Fb'), pane)).toBe(
      'expand',
    )
    expect(getSplitTransition(pane, resolve('/site-visit/a%2Fb'))).toBe(
      'collapse',
    )
    expect(getSplitTransition(resolve('/site-visit/other'), pane)).toBeNull()
    expect(getSplitTransition(resolve('/contacts/a%2Fb'), pane)).toBeNull()
    const contact = resolve('/contacts/view/split/C1')
    expect(getSplitTransition(resolve('/contacts/C1'), contact)).toBe('expand')
  })

  it('drops a record from a generic view that is not split', () => {
    const redirect = getStrayRecordRedirect(resolve('/site-visit/view/list/X'))
    expect(href(redirect)).toBe('/crm/site-visit/view/list')
  })

  it('sends a phone from a generic split view to the list or the record', () => {
    const list = getPhoneSplitRedirect(
      resolve('/site-visit/view/split?view=4'),
      'Site Visit',
      true,
    )
    expect(href(list)).toBe('/crm/site-visit/view/list?view=4')
    const record = getPhoneSplitRedirect(
      resolve('/contacts/view/split/C1#details'),
      'Contact',
      true,
    )
    expect(href(record)).toBe('/crm/contacts/C1?viewType=split#details')
    expect(
      getPhoneSplitRedirect(resolve('/contacts/view/split'), 'Contact', false),
    ).toBeNull()
  })
})

describe('linked list tab counts', () => {
  it('counts every linked tab on the full record page', () => {
    expect(hasLinkedTabCounts('ToDo', false)).toBe(true)
    expect(hasLinkedTabCounts('Contact', false)).toBe(true)
  })

  it('counts in the pane only for the doctypes CRM ships', () => {
    expect(hasLinkedTabCounts('Contact', true)).toBe(true)
    expect(hasLinkedTabCounts('CRM Organization', true)).toBe(true)
    expect(hasLinkedTabCounts('ToDo', true)).toBe(false)
  })
})

describe('getSplitCrumb', () => {
  it('leads a record page back to the split view it came from, record open', () => {
    const crumb = getSplitCrumb('Contact', 'C 1', { viewType: 'split' })
    expect(crumb.route).toMatchObject({
      name: 'Contacts',
      params: { viewType: 'split', recordId: 'C 1' },
      query: {},
    })
  })

  it('stays in the saved view', () => {
    const crumb = getSplitCrumb('Contact', 'C1', {
      viewType: 'split',
      view: 'V1',
    })
    expect(crumb.route.query).toEqual({ view: 'V1' })
  })

  it('is null for a record opened from any other view', () => {
    expect(getSplitCrumb('Contact', 'C1', {})).toBe(null)
    expect(getSplitCrumb('Contact', 'C1', { viewType: 'list' })).toBe(null)
  })
})
