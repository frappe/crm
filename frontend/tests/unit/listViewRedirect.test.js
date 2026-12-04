import { reactive, ref } from 'vue'
import router, { getGenericRouteRedirect, getListViewRedirect } from '@/router'

// the views the user can see, as crm.api.views.get_views returns them
let views = []
// views the server has that the cached list does not
let viewsAfterReload = []
vi.mock('@/stores/views', () => ({
  viewsStore: () => {
    const standardViews = ref({})
    const defaults = reactive({})
    for (const view of views) {
      if (view.is_standard)
        standardViews.value[view.dt + ' ' + view.type] = view
      if (view.is_default) defaults[view.route_name || view.dt] = view
    }
    return {
      views: { promise: Promise.resolve(), data: views },
      reload: async () => {
        views.push(...viewsAfterReload)
      },
      standardViews,
      getDefaultView: (routeName) =>
        (views.length && defaults[routeName]) || null,
      getDoctypeDefaultView: (doctype) => defaults[doctype] || null,
    }
  },
}))

const resolve = (path) => router.resolve(path)
const href = (location) => router.resolve(location).href

beforeEach(() => {
  views = []
  viewsAfterReload = []
  window.doctype_slugs = {
    'site-visit': 'Site Visit',
    'crm-lead': 'CRM Lead',
    dashboard: 'Dashboard',
  }
})

describe('getListViewRedirect', () => {
  it('opens a built-in list on its standard default split view', async () => {
    views = [
      {
        name: 's1',
        dt: 'CRM Lead',
        type: 'split',
        is_standard: 1,
        is_default: 1,
        route_name: 'Leads',
      },
    ]
    expect(href(await getListViewRedirect(resolve('/leads'), 'CRM Lead'))).toBe(
      '/crm/leads/view/split',
    )
  })

  it('keeps the split view of a doctype that has one', async () => {
    const to = resolve('/leads/view/split/L1')
    expect(await getListViewRedirect(to, 'CRM Lead')).toBeUndefined()
  })

  it('opens the list when the doctype has no split view', async () => {
    expect(
      href(await getListViewRedirect(resolve('/tasks/view/split'), 'CRM Task')),
    ).toBe('/crm/tasks/view/list')
    // any doctype on the generic pages has one
    expect(
      await getListViewRedirect(
        resolve('/site-visit/view/split/SV-1'),
        'Site Visit',
      ),
    ).toBeUndefined()
  })

  it('opens a saved split view named in the view type slot', async () => {
    views = [{ name: 'v1', label: 'Hot', dt: 'CRM Lead', type: 'split' }]
    expect(
      href(await getListViewRedirect(resolve('/leads/view/Hot'), 'CRM Lead')),
    ).toBe('/crm/leads/view/split?view=v1')
  })

  it('opens a built-in list on its standard default view type', async () => {
    views = [
      {
        name: 's1',
        dt: 'CRM Lead',
        type: 'kanban',
        is_standard: 1,
        is_default: 1,
        route_name: 'Leads',
      },
    ]
    const to = resolve('/leads')
    expect(href(await getListViewRedirect(to, 'CRM Lead'))).toBe(
      '/crm/leads/view/kanban',
    )
  })

  it("opens a built-in list on the user's custom default view", async () => {
    views = [
      {
        name: 'Hot leads',
        dt: 'CRM Lead',
        type: 'group_by',
        is_default: 1,
        route_name: 'Leads',
      },
    ]
    const to = resolve('/leads')
    expect(href(await getListViewRedirect(to, 'CRM Lead'))).toBe(
      '/crm/leads/view/group_by?view=Hot+leads',
    )
  })

  it('finds a view named in the view type slot within its doctype only', async () => {
    views = [
      { name: 'v-lead', label: 'Mine', dt: 'CRM Lead', type: 'kanban' },
      { name: 'v-deal', label: 'Theirs', dt: 'CRM Deal', type: 'kanban' },
    ]
    expect(
      href(await getListViewRedirect(resolve('/leads/view/Mine'), 'CRM Lead')),
    ).toBe('/crm/leads/view/kanban?view=v-lead')
    expect(
      href(
        await getListViewRedirect(resolve('/leads/view/Theirs'), 'CRM Lead'),
      ),
    ).toBe('/crm/leads/view/list')
  })

  it('leaves a list with a standard view type as it is', async () => {
    expect(
      await getListViewRedirect(resolve('/leads/view/list'), 'CRM Lead'),
    ).toBeUndefined()
  })
})

describe('getGenericRouteRedirect', () => {
  it("opens a generic list on the doctype's default view", async () => {
    views = [
      {
        name: 'By status',
        dt: 'Site Visit',
        type: 'group_by',
        is_default: 1,
        route_name: '',
      },
    ]
    expect(href(await getGenericRouteRedirect(resolve('/site-visit')))).toBe(
      '/crm/site-visit/view/group_by?view=By+status',
    )
  })

  it('opens a generic list as a list when there is no default', async () => {
    expect(href(await getGenericRouteRedirect(resolve('/site-visit')))).toBe(
      '/crm/site-visit/view/list',
    )
    // a doctype whose slug is a page's word stays under /app/
    expect(href(await getGenericRouteRedirect(resolve('/app/dashboard')))).toBe(
      '/crm/app/dashboard/view/list',
    )
  })

  it('opens a saved view under its own view type', async () => {
    views = [{ name: 7, dt: 'Site Visit', type: 'kanban' }]
    const open = (path) => getGenericRouteRedirect(resolve(path))
    expect(await open('/site-visit/view/kanban?view=7')).toBeUndefined()
    expect(href(await open('/site-visit/view/list?view=7&x=1'))).toBe(
      '/crm/site-visit/view/kanban?view=7&x=1',
    )
    expect(href(await open('/site-visit/view/foo?view=7'))).toBe(
      '/crm/site-visit/view/kanban?view=7',
    )
  })

  it('finds a saved view newer than the cached list', async () => {
    viewsAfterReload = [{ name: 9, dt: 'Site Visit', type: 'list' }]
    expect(
      await getGenericRouteRedirect(resolve('/site-visit/view/list?view=9')),
    ).toBeUndefined()
  })

  it('drops an unknown saved view to the list', async () => {
    views = [{ name: 'v8', dt: 'CRM Lead', type: 'list' }]
    expect(
      href(
        await getGenericRouteRedirect(
          resolve('/site-visit/view/foo?view=v8&x=1'),
        ),
      ),
    ).toBe('/crm/site-visit/view/list?x=1')
  })

  it('sends the generic URL of a built-in doctype to its own page', async () => {
    expect(
      href(await getGenericRouteRedirect(resolve('/app/crm-lead?view=v1&x=1'))),
    ).toBe('/crm/leads/view?view=v1&x=1')
    expect(
      href(await getGenericRouteRedirect(resolve('/app/crm-lead/CRM-LEAD-7'))),
    ).toBe('/crm/leads/CRM-LEAD-7')
  })

  it('sends a /app/ address to the short one when no page has the word', async () => {
    expect(
      href(await getGenericRouteRedirect(resolve('/app/site-visit/SV%2F1'))),
    ).toBe('/crm/site-visit/SV%2F1')
    expect(
      href(
        await getGenericRouteRedirect(resolve('/app/site-visit/view/kanban')),
      ),
    ).toBe('/crm/site-visit/view/kanban')
  })

  it('shows a saved split view as a list on a phone, without looping', async () => {
    views = [{ name: 5, dt: 'Site Visit', type: 'split' }]
    const open = (path) => getGenericRouteRedirect(resolve(path))
    expect(href(await open('/site-visit/view/list?view=5'))).toBe(
      '/crm/site-visit/view/split?view=5',
    )
    const width = window.innerWidth
    Object.defineProperty(window, 'innerWidth', {
      value: 390,
      configurable: true,
    })
    try {
      expect(await open('/site-visit/view/list?view=5')).toBeUndefined()
    } finally {
      Object.defineProperty(window, 'innerWidth', {
        value: width,
        configurable: true,
      })
    }
  })

  it('sends a split URL of a built-in page with no split view to its list', async () => {
    window.doctype_slugs['crm-task'] = 'CRM Task'
    expect(
      href(
        await getGenericRouteRedirect(resolve('/app/crm-task/view/split/T-1')),
      ),
    ).toBe('/crm/tasks/view/list')
  })

  it('lets a record, and a slug with no doctype, render as they are', async () => {
    expect(
      await getGenericRouteRedirect(resolve('/site-visit/SV-1')),
    ).toBeUndefined()
    expect(
      await getGenericRouteRedirect(resolve('/app/no-such-doctype')),
    ).toBeUndefined()
  })
})
