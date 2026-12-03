import { describe, expect, it, vi } from 'vitest'

vi.mock('@/router', () => ({
  default: { hasRoute: (name) => name !== 'Dashboard' },
}))

import {
  add,
  addableViews,
  doctypeRefusal,
  drop,
  fromLayer,
  isChanged,
  moveBy,
  nest,
  newKey,
  remove,
  saveRefusal,
  sectionLabelRefusal,
  toggleHidden,
  toPayload,
  update,
  urlRefusal,
  viewRefusal,
} from '@/components/CustomizeSidebar/rows'
import {
  BUILT_IN_DOCTYPES,
  getSidebarLayout,
  isSafeUrl,
  navigationItems,
} from '@/utils/navigation'

const page = (key, extra = {}) => ({
  key,
  type: 'CRM Page',
  label: key,
  link_to: key,
  child: 0,
  ...extra,
})
const viewSection = (key) => ({
  key,
  type: 'View Section',
  label: key,
  collapsible: 1,
  child: 0,
})

// As `get_sidebar_layer` returns it: a section, then its rows with `child: 1`.
const LAYER = [
  page('leads'),
  page('deals'),
  page('notes'),
  {
    key: '12bba25256',
    type: 'Section Break',
    label: 'Admin',
    collapsible: 1,
    child: 0,
    added: 1,
  },
  {
    key: 'Link|DocType|CRM Product||',
    type: 'Link',
    link_type: 'DocType',
    link_to: 'CRM Product',
    label: 'Products',
    child: 1,
  },
  viewSection('public_views'),
  viewSection('pinned_views'),
]
const ROWS = fromLayer(LAYER)
const SECTION = '12bba25256'
const PRODUCT = 'Link|DocType|CRM Product||'
const keys = (rows) => rows.map((row) => row.key)

describe('Customize sidebar draft and the server shape', () => {
  it('reads section membership from `child` and writes it back', () => {
    expect(ROWS.find((row) => row.key === PRODUCT).parent_key).toBe(SECTION)
    expect(toPayload(ROWS)).toEqual(LAYER)
  })

  it('reads a child row with no section above it, or under a View Section, into the main list', () => {
    const rows = fromLayer([
      page('leads', { child: 1 }),
      viewSection('public_views'),
      page('deals', { child: 1 }),
    ])
    expect(keys(rows)).toEqual(['leads', 'deals', 'public_views'])
    expect(toPayload(rows).map((row) => row.child)).toEqual([0, 0, 0])
  })

  it('sends a new row without its draft key, and its items with `child: 1`', () => {
    const section = {
      key: newKey(),
      type: 'Section Break',
      label: 'Partners',
      added: 1,
    }
    const withSection = add(ROWS, section)
    const doctype = {
      key: newKey(),
      type: 'Link',
      link_type: 'DocType',
      link_to: 'ToDo',
      label: 'ToDo',
      added: 1,
    }
    const payload = toPayload(add(withSection, doctype, section.key))
    const sent = payload.filter((row) => row.added && !row.key)
    expect(sent).toEqual([
      { type: 'Section Break', label: 'Partners', added: 1, child: 0 },
      {
        type: 'Link',
        link_type: 'DocType',
        link_to: 'ToDo',
        label: 'ToDo',
        added: 1,
        child: 1,
      },
    ])
    expect(payload.every((row) => !('parent_key' in row))).toBe(true)
  })

  it('drops markers when telling a change and when saving', () => {
    const marked = ROWS.map((row) => ({ ...row, no_access: 1 }))
    expect(isChanged(ROWS, marked)).toBe(false)
    expect(toPayload(marked)[0]).not.toHaveProperty('no_access')
    expect(isChanged(ROWS, toggleHidden(ROWS, 'deals'))).toBe(true)
  })
})

describe('Customize sidebar rows', () => {
  it('moves a row among its siblings only', () => {
    expect(keys(moveBy(ROWS, 'deals', -1)).slice(0, 3)).toEqual([
      'deals',
      'leads',
      'notes',
    ])
    expect(moveBy(ROWS, 'leads', -1)).toBe(ROWS)
    expect(keys(moveBy(ROWS, SECTION, 1)).slice(3)).toEqual([
      'public_views',
      SECTION,
      PRODUCT,
      'pinned_views',
    ])
  })

  it('skips hidden siblings unless they are shown', () => {
    const rows = toggleHidden(ROWS, 'deals')
    const shown = (row) => !row.hidden
    expect(keys(moveBy(rows, 'notes', -1, shown)).slice(0, 3)).toEqual([
      'notes',
      'leads',
      'deals',
    ])
  })

  it('puts items only into a Section Break, never a View Section', () => {
    expect(
      nest(ROWS, 'leads', SECTION).find((row) => row.key === 'leads')
        .parent_key,
    ).toBe(SECTION)
    expect(nest(ROWS, 'leads', 'public_views')).toMatch(/fills itself/)
    expect(nest(ROWS, SECTION, 'public_views')).toMatch(/main list/)
    expect(drop(ROWS, 'notes', 'pinned_views')).toMatch(/fills itself/)
  })

  it('keeps the main list above every section', () => {
    const dropped = drop(ROWS, PRODUCT, 'leads')
    expect(keys(dropped).slice(0, 2)).toEqual([PRODUCT, 'leads'])
    expect(drop(ROWS, SECTION, 'leads')).toMatch(/below the main list/)
    expect(keys(drop(ROWS, 'pinned_views', SECTION)).slice(3)).toEqual([
      'pinned_views',
      SECTION,
      PRODUCT,
      'public_views',
    ])
  })

  it('leaves a section where it is when dropped on its own item', () => {
    expect(drop(ROWS, SECTION, PRODUCT)).toBe(ROWS)
  })

  it('adds a section before Public Views and a DocType into the chosen section', () => {
    const withSection = add(ROWS, { key: 'new:a', type: 'Section Break' })
    expect(keys(withSection).slice(-3)).toEqual([
      'new:a',
      'public_views',
      'pinned_views',
    ])
    const withDoctype = add(ROWS, { key: 'new:b', type: 'Link' }, SECTION)
    expect(keys(withDoctype).slice(3, 6)).toEqual([SECTION, PRODUCT, 'new:b'])
  })

  it('deletes only rows the layer added, and a deleted section returns its items to the main list', () => {
    expect(remove(ROWS, 'leads')).toMatch(/Hide it instead/)
    expect(remove(ROWS, PRODUCT)).toMatch(/Hide it instead/)
    const rows = remove(ROWS, SECTION)
    expect(keys(rows)).toEqual([
      'leads',
      'deals',
      'notes',
      PRODUCT,
      'public_views',
      'pinned_views',
    ])
    expect(rows.find((row) => row.key === PRODUCT).parent_key).toBeNull()
  })

  it('lets an inherited row change only its presentation', () => {
    const rows = update(ROWS, 'leads', { label: 'Prospects', link_to: 'Other' })
    expect(rows[0]).toMatchObject({ label: 'Prospects', link_to: 'leads' })
    const below = [page('leads', { icon: 'star' })]
    expect(update(ROWS, 'leads', { icon: '' }, below)[0].icon).toBe('star')
  })

  it('refuses a DocType a built-in page or another row already opens', () => {
    expect(doctypeRefusal(ROWS, 'CRM Lead', BUILT_IN_DOCTYPES)).toBe(
      'Leads already opens CRM Lead.',
    )
    expect(doctypeRefusal(ROWS, 'CRM Product', BUILT_IN_DOCTYPES)).toBe(
      'CRM Product is already in the sidebar, as Products.',
    )
    expect(
      doctypeRefusal(ROWS, 'CRM Product', BUILT_IN_DOCTYPES, PRODUCT),
    ).toBeNull()
  })

  it('refuses a blank section label or one another section has', () => {
    expect(sectionLabelRefusal(ROWS, '  ')).toBe('Give the section a label.')
    expect(sectionLabelRefusal(ROWS, ' admin ')).toBe(
      'A section called Admin is already in the sidebar.',
    )
    expect(sectionLabelRefusal(ROWS, 'Admin', '12bba25256')).toBeFalsy()
    expect(sectionLabelRefusal(ROWS, 'Partners')).toBeFalsy()
  })

  it('refuses to save a section it added whose label another section has', () => {
    expect(saveRefusal(ROWS)).toBeFalsy()
    const twice = [
      ...ROWS,
      { key: 'new:b', type: 'Section Break', label: 'Admin', added: 1 },
    ]
    expect(saveRefusal(twice)).toBe(
      'A section called Admin is already in the sidebar.',
    )
  })

  it('knows the seven DocTypes a sidebar page opens', () => {
    expect(Object.keys(BUILT_IN_DOCTYPES).sort()).toEqual([
      'CRM Call Log',
      'CRM Deal',
      'CRM Lead',
      'CRM Organization',
      'CRM Task',
      'Contact',
      'FCRM Note',
    ])
  })
})

describe('Sidebar layout', () => {
  const today = [
    ...navigationItems.map((item) =>
      page(item.key, { label: item.label, link_to: item.route }),
    ),
    viewSection('public_views'),
    viewSection('pinned_views'),
  ]

  it('draws the built-in pages that have a route', () => {
    const { main, sections } = getSidebarLayout(today)
    expect(main.map((entry) => entry.key)).toEqual([
      'Home',
      'Leads',
      'Deals',
      'Contacts',
      'Organizations',
      'Notes',
      'Tasks',
      'Calendar',
      'Call Logs',
    ])
    expect(main[1].icon).toBe(navigationItems[2].icon)
    expect(sections.map((entry) => [entry.key, entry.fillsFrom])).toEqual([
      ['public_views', 'public_views'],
      ['pinned_views', 'pinned_views'],
    ])
  })

  it('gives each section its own icon, else one by type', () => {
    const { sections } = getSidebarLayout([
      viewSection('public_views'),
      { ...viewSection('pinned_views'), icon: 'star' },
      { key: SECTION, type: 'Section Break', label: 'Setup' },
    ])
    expect(sections.map((entry) => entry.icon)).toEqual([
      'globe',
      'star',
      'folder',
    ])
  })

  it('gives a built-in page the icon its row sets', () => {
    const { main } = getSidebarLayout([
      page('leads', { link_to: 'Leads', icon: 'star' }),
    ])
    expect(main[0].icon).toBe('star')
  })

  it('puts child rows in their section and opens DocType rows on the generic list', () => {
    window.doctype_slugs = { 'crm-product': 'CRM Product' }
    const items = [
      ...today,
      {
        key: SECTION,
        type: 'Section Break',
        label: 'Setup',
        collapsible: 1,
        keep_closed: 1,
      },
      page('tasks', { link_to: 'Tasks', child: 1 }),
      {
        key: PRODUCT,
        type: 'Link',
        link_type: 'DocType',
        link_to: 'CRM Product',
        child: 1,
      },
      {
        key: 'Link|DocType|ToDo||',
        type: 'Link',
        link_type: 'DocType',
        link_to: 'ToDo',
        child: 1,
      },
    ]
    const { sections } = getSidebarLayout(items)
    expect(sections.map((entry) => [entry.key, entry.opened])).toEqual([
      ['public_views', true],
      ['pinned_views', true],
      [SECTION, false],
    ])
    expect(sections[2].links).toEqual([
      expect.objectContaining({ key: 'Tasks' }),
      {
        key: 'doctype:CRM Product',
        label: 'CRM Product',
        icon: 'table',
        to: { path: '/crm-product', query: {} },
      },
    ])
    delete window.doctype_slugs
  })
})

describe('Saved view rows', () => {
  const views = [
    { name: 1, label: 'Hot leads', dt: 'CRM Lead', public: 1, user: '' },
    {
      name: 2,
      label: 'My deals',
      dt: 'CRM Deal',
      public: 0,
      user: 'ana@x.com',
    },
    { name: 3, label: 'Bo deals', dt: 'CRM Deal', public: 0, user: 'bo@x.com' },
    { name: 4, label: 'Leads', dt: 'CRM Lead', public: 1, is_standard: 1 },
  ]
  const names = (list) => list.map((view) => view.name)

  it("offers public views to Everyone, and the user's own too under Just me", () => {
    expect(names(addableViews(views, 'site', 'ana@x.com'))).toEqual([1])
    expect(names(addableViews(views, 'user', 'ana@x.com'))).toEqual([1, 2])
    expect(addableViews(undefined, 'user', 'ana@x.com')).toEqual([])
  })

  it('refuses a view a row already opens', () => {
    const row = {
      key: 'View|CRM View Settings|1||',
      type: 'View',
      link_type: 'CRM View Settings',
      link_to: '1',
      label: 'Hot',
    }
    expect(viewRefusal([...ROWS, row], views[0])).toBe(
      'Hot leads is already in the sidebar, as Hot.',
    )
    expect(
      viewRefusal([...ROWS, { ...row, label: 'Hot leads' }], views[0]),
    ).toBe('Hot leads is already in the sidebar.')
    expect(viewRefusal(ROWS, views[0])).toBeNull()
  })

  it('draws a View row as a link to its view, and drops one whose view is unknown', () => {
    const row = (name, extra = {}) => ({
      key: `View|CRM View Settings|${name}||`,
      type: 'View',
      link_type: 'CRM View Settings',
      link_to: String(name),
      label: '',
      ...extra,
    })
    const byName = { 1: { ...views[0], route_name: 'Leads', type: 'list' } }
    const { main } = getSidebarLayout([row(1), row(9)], {
      getView: (name) => byName[name],
    })
    expect(main).toEqual([
      {
        key: '1',
        label: 'Hot leads',
        icon: navigationItems.find((item) => item.route === 'Leads').icon,
        to: { name: 'Leads', params: { viewType: 'list' }, query: { view: 1 } },
      },
    ])
    const renamed = getSidebarLayout([row(1, { label: 'Hot', icon: 'star' })], {
      getView: (name) => byName[name],
    }).main[0]
    expect([renamed.label, renamed.icon]).toEqual(['Hot', 'star'])
  })
})

describe('Link rows', () => {
  const link = (url, extra = {}) => ({
    key: `Link|URL||${url}|`,
    type: 'Link',
    link_type: 'URL',
    url,
    label: 'Team report',
    child: 0,
    ...extra,
  })

  it('opens web addresses and paths on this site, nothing else', () => {
    for (const url of [
      'https://example.com',
      'HTTP://example.com/a?b=1',
      '/team-report',
      '/app/todo',
    ]) {
      expect(isSafeUrl(url), url).toBe(true)
    }
    for (const url of [
      undefined,
      '',
      'javascript:alert(1)',
      ' javascript:alert(1)',
      '//example.com',
      '/\\example.com',
      'data:text/html,hi',
      'mailto:a@b.c',
      'https://',
      '/a b',
    ]) {
      expect(isSafeUrl(url), url).toBe(false)
    }
  })

  it('refuses a blank or unsafe address, or one another row opens', () => {
    expect(urlRefusal(ROWS, '')).toBe('Enter the address the link opens.')
    expect(urlRefusal(ROWS, 'javascript:alert(1)')).toMatch(/web address/)
    const rows = [...ROWS, link('/team-report')]
    expect(urlRefusal(rows, '/team-report')).toBe(
      '/team-report is already in the sidebar, as Team report.',
    )
    expect(urlRefusal(rows, '/team-report', rows.at(-1).key)).toBeNull()
    expect(urlRefusal(rows, 'https://example.com')).toBeNull()
  })

  it('refuses to save a link it added that cannot open', () => {
    const own = link('/team-report', { added: 1, url: 'javascript:x' })
    expect(saveRefusal([...ROWS, own])).toMatch(/web address/)
    expect(saveRefusal([...ROWS, { ...own, url: '/team-report' }])).toBe(
      undefined,
    )
  })

  it('sends a new link with its address and new-tab flag', () => {
    const row = link('/team-report', {
      key: newKey(),
      open_in_new_tab: 1,
      added: 1,
    })
    const [sent] = toPayload([row])
    expect(sent).toMatchObject({
      type: 'Link',
      link_type: 'URL',
      url: '/team-report',
      open_in_new_tab: 1,
      child: 0,
    })
    expect(sent).not.toHaveProperty('key')
  })

  it('draws a link row as a plain link, and drops one that cannot open', () => {
    const { main } = getSidebarLayout([
      link('/team-report', { open_in_new_tab: 1 }),
      link('https://example.com', { label: '', icon: 'book' }),
      link('javascript:alert(1)'),
    ])
    expect(main).toEqual([
      {
        key: 'Link|URL||/team-report|',
        label: 'Team report',
        icon: 'link',
        href: '/team-report',
        newTab: true,
      },
      {
        key: 'Link|URL||https://example.com|',
        label: 'https://example.com',
        icon: 'book',
        href: 'https://example.com',
        newTab: false,
      },
    ])
  })
})
