import router from '@/router'
import {
  getListViewOrigin,
  getReturnedRecord,
} from '@/composables/listRecordRoute'
import { landingRoute, viewRoute } from '@/utils/landingPage'
import {
  getDoctypeFromSlug,
  getDoctypeLabel,
  getDoctypeRoute,
  getDoctypeSlug,
  getLinkedRecordRoute,
  getRouteRecord,
} from '@/utils/doctypeRoutes'

// the boot's slug map: the server keeps the first-created doctype for a shared slug
const slugs = {
  'site-visit': 'Site Visit',
  'crm-lead': 'CRM Lead',
  'fcrm-note': 'FCRM Note',
  // Frappe's Dashboard doctype: its slug is the word of CRM's Dashboard page
  dashboard: 'Dashboard',
}

beforeEach(() => {
  window.doctype_slugs = slugs
})

describe('getDoctypeRoute', () => {
  it('opens a generic doctype on the generic pages', () => {
    // the router then picks the user's default view type
    expect(router.resolve(getDoctypeRoute('Site Visit')).href).toBe(
      '/crm/site-visit',
    )
    expect(router.resolve('/site-visit').name).toBe('Generic List')
    expect(
      router.resolve(
        getDoctypeRoute('Site Visit', null, { viewType: 'kanban', view: 'v1' }),
      ).href,
    ).toBe('/crm/site-visit/view/kanban?view=v1')
    expect(router.resolve(getDoctypeRoute('Site Visit', 'SV-1')).href).toBe(
      '/crm/site-visit/SV-1',
    )
  })

  it('keeps a page on its word and opens a clashing doctype under /app/', () => {
    expect(router.resolve('/dashboard').name).toBe('Dashboard')
    expect(router.resolve(getDoctypeRoute('Dashboard')).href).toBe(
      '/crm/app/dashboard',
    )
    expect(router.resolve('/app/dashboard')).toMatchObject({
      name: 'Generic List',
      params: { slug: 'dashboard' },
    })
    expect(
      router.resolve(getDoctypeRoute('Dashboard', null, { viewType: 'list' })),
    ).toMatchObject({ name: 'Generic List', path: '/app/dashboard/view/list' })
    expect(router.resolve(getDoctypeRoute('Dashboard', 'Sales'))).toMatchObject(
      {
        name: 'Generic Record',
        params: { slug: 'dashboard', name: 'Sales' },
      },
    )
  })

  it('shows Invalid Page for any path no route takes', () => {
    expect(router.resolve('/a/b/c/d/e').name).toBe('Invalid Page')
  })

  it('opens a doctype with a built-in page on that page', () => {
    expect(router.resolve(getDoctypeRoute('CRM Lead')).href).toBe(
      '/crm/leads/view',
    )
    expect(router.resolve(getDoctypeRoute('CRM Lead', 'CRM-LEAD-1')).href).toBe(
      '/crm/leads/CRM-LEAD-1',
    )
    // a note opens in a dialog at its own address under the list's word
    expect(router.resolve(getDoctypeRoute('FCRM Note', 'n1')).href).toBe(
      '/crm/notes/n1',
    )
    expect(router.resolve(getDoctypeRoute('CRM Task', 7)).href).toBe(
      '/crm/tasks/7',
    )
    expect(router.resolve(getDoctypeRoute('CRM Call Log', 'CALL-1')).href).toBe(
      '/crm/call-logs/CALL-1',
    )
  })

  it('names the list view a record is opened from, for its breadcrumbs', () => {
    const from = { viewType: 'kanban', view: 12 }
    expect(
      router.resolve(getDoctypeRoute('Site Visit', 'SV-1', from)).href,
    ).toBe('/crm/site-visit/SV-1?viewType=kanban&view=12')
    expect(router.resolve(getDoctypeRoute('CRM Deal', 'D-1', from)).href).toBe(
      '/crm/deals/D-1?viewType=kanban&view=12',
    )
    // a dialog record opens over the list it came from
    expect(router.resolve(getDoctypeRoute('CRM Task', 7, from)).href).toBe(
      '/crm/tasks/7',
    )
    expect(getListViewOrigin({ viewType: 'kanban', view: '12' })).toEqual({
      viewType: 'kanban',
      view: '12',
    })
    expect(getListViewOrigin({ view: '12' }).viewType).toBe('list')
    expect(getListViewOrigin({}).viewType).toBeNull()
  })

  it('gives no route to a doctype that does not open in CRM', () => {
    // a single, or the later of two doctypes with one slug
    expect(getDoctypeRoute('FCRM Settings')).toBeNull()
    expect(getDoctypeRoute('Site-Visit')).toBeNull()
  })

  it('opens a record named "view" as a record, not the list', () => {
    const { href } = router.resolve(getDoctypeRoute('Site Visit', 'view'))
    expect(href).toBe('/crm/site-visit/view')
    expect(router.resolve('/site-visit/view')).toMatchObject({
      name: 'Generic Record',
      params: { slug: 'site-visit', name: 'view' },
    })
    expect(router.resolve('/site-visit/view/kanban')).toMatchObject({
      name: 'Generic List',
      params: { slug: 'site-visit', viewType: 'kanban' },
    })
  })

  it.each([
    'view',
    'SV/2026/0007',
    'Visit #12',
    'What? Why',
    '100% done',
    'Name with  spaces',
    'a/b#c?d%e f',
  ])('keeps the record name %j through the URL', (name) => {
    const { href } = router.resolve(getDoctypeRoute('Site Visit', name))
    expect(href).not.toMatch(/[#?]/)
    expect(href.split('/')).toHaveLength(4)

    const resolved = router.resolve(href.replace('/crm', ''))
    expect(resolved.name).toBe('Generic Record')
    expect(resolved.params).toEqual({ slug: 'site-visit', name })
  })
})

describe('slug lookups', () => {
  it('reads only the slug map, never object keys', () => {
    expect(getDoctypeFromSlug('site-visit')).toBe('Site Visit')
    expect(getDoctypeFromSlug('constructor')).toBeNull()
    expect(getDoctypeSlug('Site Visit')).toBe('site-visit')
    expect(getDoctypeSlug('No Such Doctype')).toBeNull()
  })
})

describe('generic views and landing pages', () => {
  it('opens a generic doctype view, which has no route_name, by its dt', () => {
    const view = { name: 'v1', dt: 'Site Visit', type: 'group_by' }
    expect(router.resolve(viewRoute(view)).href).toBe(
      '/crm/site-visit/view/group_by?view=v1',
    )
  })

  it('opens a landing page stored as app/<slug>', () => {
    expect(landingRoute('app/site-visit', [], () => false)).toEqual({
      path: '/app/site-visit',
    })
  })
})

describe('getRouteRecord', () => {
  it('reads the record of a built-in or a generic record page', () => {
    expect(getRouteRecord(router.resolve('/leads/L-1'))).toEqual({
      doctype: 'CRM Lead',
      name: 'L-1',
    })
    expect(getRouteRecord(router.resolve('/site-visit/a%2Fb%20c'))).toEqual({
      doctype: 'Site Visit',
      name: 'a/b c',
    })
  })

  it('gives null for a list, a page or an unknown slug', () => {
    for (const path of ['/leads', '/site-visit', '/calendar', '/nope/x']) {
      expect(getRouteRecord(router.resolve(path))).toBeNull()
    }
  })
})

describe('getLinkedRecordRoute', () => {
  const href = (field, doc) =>
    router.resolve(getLinkedRecordRoute(field, doc)).href

  it('opens a Link value on its doctype page', () => {
    const field = {
      fieldname: 'visit',
      fieldtype: 'Link',
      options: 'Site Visit',
    }
    expect(href(field, { visit: 'SV #1' })).toBe('/crm/site-visit/SV%20%231')
    const lead = { fieldname: 'lead', fieldtype: 'Link', options: 'CRM Lead' }
    expect(href(lead, { lead: 'L-1' })).toBe('/crm/leads/L-1')
  })

  it("opens a Dynamic Link value on the doctype in its options' field", () => {
    const field = {
      fieldname: 'reference_name',
      fieldtype: 'Dynamic Link',
      options: 'reference_doctype',
    }
    const doc = { reference_doctype: 'Dashboard', reference_name: 'Sales' }
    expect(href(field, doc)).toBe('/crm/app/dashboard/Sales')
    expect(getLinkedRecordRoute(field, { reference_name: 'Sales' })).toBeNull()
  })

  it('gives null for an empty value, another fieldtype or a doctype that does not open', () => {
    const field = { fieldname: 'x', fieldtype: 'Link', options: 'Site Visit' }
    expect(getLinkedRecordRoute(field, { x: '' })).toBeNull()
    expect(
      getLinkedRecordRoute({ ...field, fieldtype: 'Data' }, { x: 'SV-1' }),
    ).toBeNull()
    expect(
      getLinkedRecordRoute({ ...field, options: 'FCRM Settings' }, { x: 'a' }),
    ).toBeNull()
  })
})

describe('CRM Organization on the generic pages', () => {
  it('keeps its old URLs and route names, on the generic pages', () => {
    const list = router.resolve('/organizations')
    expect(list.name).toBe('Organizations')
    expect(list.matched[0].props.default).toEqual({
      doctype: 'CRM Organization',
    })
    expect(router.resolve('/organizations/view/kanban').name).toBe(
      'Organizations',
    )

    const record = router.resolve('/organizations/Acme%20Inc')
    expect(record.name).toBe('Organization')
    expect(record.matched[0].props.default(record)).toEqual({
      doctype: 'CRM Organization',
      name: 'Acme Inc',
    })
  })

  it('links to it by its old route names', () => {
    expect(router.resolve(getDoctypeRoute('CRM Organization')).href).toBe(
      '/crm/organizations/view',
    )
    expect(
      router.resolve(getDoctypeRoute('CRM Organization', 'Acme Inc')).href,
    ).toBe('/crm/organizations/Acme%20Inc')
  })

  it('opens saved views and landing pages stored with route_name Organizations', () => {
    const view = {
      name: 'v2',
      dt: 'CRM Organization',
      route_name: 'Organizations',
      type: 'kanban',
    }
    expect(router.resolve(viewRoute(view)).href).toBe(
      '/crm/organizations/view/kanban?view=v2',
    )
    expect(
      landingRoute('Organizations', [], (name) => router.hasRoute(name)),
    ).toEqual({ name: 'Organizations' })
  })

  it('names its pages Organizations', () => {
    expect(getDoctypeLabel('CRM Organization')).toBe('Organizations')
    expect(getDoctypeLabel('Site Visit')).toBe('Site Visit')
  })
})

describe('Contact on the generic pages', () => {
  it('keeps its old URLs and route names, on the generic pages at every width', () => {
    const list = router.resolve('/contacts')
    expect(list.name).toBe('Contacts')
    expect(list.matched[0].props.default).toEqual({ doctype: 'Contact' })
    expect(router.resolve('/contacts/view/group_by').name).toBe('Contacts')

    const record = router.resolve('/contacts/Jane%20Doe')
    expect(record.name).toBe('Contact')
    expect(record.matched[0].props.default(record)).toEqual({
      doctype: 'Contact',
      name: 'Jane Doe',
    })
    expect(record.matched[0].components.default.toString()).toContain(
      'GenericRecord',
    )
  })

  it('links to it by its old route names', () => {
    expect(router.resolve(getDoctypeRoute('Contact')).href).toBe(
      '/crm/contacts/view',
    )
    expect(router.resolve(getDoctypeRoute('Contact', 'Jane Doe')).href).toBe(
      '/crm/contacts/Jane%20Doe',
    )
  })

  it('opens saved views and landing pages stored with route_name Contacts', () => {
    const view = {
      name: 'v3',
      dt: 'Contact',
      route_name: 'Contacts',
      type: 'list',
    }
    expect(router.resolve(viewRoute(view)).href).toBe(
      '/crm/contacts/view/list?view=v3',
    )
    expect(
      landingRoute('Contacts', [], (name) => router.hasRoute(name)),
    ).toEqual({ name: 'Contacts' })
    expect(getDoctypeLabel('Contact')).toBe('Contacts')
  })
})

describe('getReturnedRecord', () => {
  it('names the record a list came straight back from', () => {
    // a crumb pushes past the record; Back leaves it as the entry ahead
    expect(
      getReturnedRecord(router, 'CRM Deal', { back: '/deals/D-1?view=5' }),
    ).toBe('D-1')
    expect(
      getReturnedRecord(router, 'Site Visit', {
        back: '/deals/D-1',
        forward: '/site-visit/SV-1',
      }),
    ).toBe('SV-1')
    // another doctype's record, a list, or no history
    expect(
      getReturnedRecord(router, 'CRM Deal', { back: '/contacts/C-1' }),
    ).toBeNull()
    expect(
      getReturnedRecord(router, 'CRM Deal', { back: '/deals/view/list' }),
    ).toBeNull()
    expect(getReturnedRecord(router, 'CRM Deal', null)).toBeNull()
  })
})
