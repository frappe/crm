const requests = []
let reply = () => Promise.resolve([])
vi.mock('frappe-ui', async (importOriginal) => ({
  ...(await importOriginal()),
  frappeRequest: vi.fn((options) => {
    requests.push(options)
    return reply(options)
  }),
}))

const { groupCommands } = await import('@/utils/commandPalette')
const { getViewIcon } = await import('@/utils/inbox')
const { navigateCommands, pageViewCommands } = await import(
  '@/components/CommandPalette/navigateCommands'
)
const { getRecentItem, recentRows, recordRecent } = await import(
  '@/components/CommandPalette/paletteRecent'
)
const { capPageGroup } = await import('@/components/CommandPalette/phoneLayout')
const { readRecent, recordTitleKey } = await import('@/utils/recentRecords')

const flush = () => new Promise((resolve) => setTimeout(resolve))
const resolve = (to) =>
  `/${to.name.toLowerCase()}${to.query?.view ? `?view=${to.query.view}` : ''}`
const leadsSection = {
  key: 'main',
  name: 'All Views',
  hideLabel: true,
  views: [
    { key: 'leads', label: 'Leads', icon: 'list', to: { name: 'Leads' } },
  ],
}

function view(name, label, fields = {}) {
  return {
    name,
    label,
    dt: 'CRM Lead',
    route_name: 'Leads',
    type: 'list',
    ...fields,
  }
}

const VIEWS = [
  view('v1', 'My open leads', { pinned: 1 }),
  view('v2', 'Leads from India', { public: 1 }),
  view('v3', 'Hot leads', { pinned: 1, icon: 'flame' }),
  view('std', 'List', { is_standard: 1 }),
  view('d1', 'My open deals', { dt: 'CRM Deal', route_name: 'Deals' }),
]

const titles = (groups) =>
  groups.map((group) => [group.title, group.items.map((item) => item.title)])

describe('saved views as Navigate rows', () => {
  const rows = navigateCommands([leadsSection], [], resolve, () => null, VIEWS)

  it("lists every saved view with its list's name, not the standard ones", () => {
    const views = rows.filter((row) => row.savedView)
    expect(
      views.map((row) => [row.title, row.value, row.subtitle, row.to]),
    ).toEqual([
      ['My open leads', 'Leads', 'View', expect.any(Object)],
      ['Leads from India', 'Leads', 'View', expect.any(Object)],
      ['Hot leads', 'Leads', 'View', expect.any(Object)],
      ['My open deals', 'Deals', 'View', expect.any(Object)],
    ])
    expect(views.find((row) => row.title === 'Hot leads').icon).toBe('flame')
    expect(views[0].href).toBe('/leads?view=v1')
  })

  it('names an Inbox view after the Inbox page, not its doctype', () => {
    const inbox = view('i1', 'WhatsApp unread', {
      dt: 'CRM Inbox Item',
      route_name: 'Inbox',
      filters: '{"channel": "whatsapp", "unread": 1}',
    })
    const [row] = navigateCommands([], [], resolve, () => null, [inbox])
    expect([row.title, row.value, row.subtitle]).toEqual([
      'WhatsApp unread',
      'Inbox',
      'View',
    ])
    expect(row.keywords).toContain('Inbox')
    // the sidebar's icon: the view's channel
    expect(row.icon).toBe(getViewIcon(inbox))
  })

  it('finds a view from anywhere by its name, typed only', () => {
    expect(titles(groupCommands(rows, ''))).toEqual([['Navigate', ['Leads']]])
    expect(titles(groupCommands(rows, 'my open'))).toEqual([
      ['Navigate', ['My open leads', 'My open deals']],
    ])
  })

  it("puts the list's own row above its views", () => {
    const [navigate] = groupCommands(rows, 'leads')
    expect(navigate.items[0].title).toBe('Leads')
    expect(navigate.items.map((item) => item.title)).toContain('Hot leads')
  })

  it('draws a saved view the sidebar holds as the view, before any text too', () => {
    const pinned = {
      key: 'pinned',
      name: 'Pinned Views',
      views: [
        {
          key: 'v1',
          label: 'My open leads',
          to: { name: 'Leads', query: { view: 'v1' } },
        },
      ],
    }
    const withPinned = navigateCommands(
      [leadsSection, pinned],
      [],
      resolve,
      () => null,
      VIEWS,
    )
    expect(titles(groupCommands(withPinned, ''))).toEqual([
      ['Navigate', ['Leads', 'My open leads']],
    ])
    expect(
      withPinned.filter((row) => row.title === 'My open leads'),
    ).toHaveLength(1)
  })

  it('leaves out a view the router cannot open, and keeps the other rows', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    // as vue-router does for a route name it does not have
    const strict = (to) => {
      if (to.name === 'Email Templates') throw new Error('No match')
      return resolve(to)
    }
    const stale = view('old', 'Old templates', {
      dt: '',
      route_name: 'Email Templates',
      pinned: 1,
    })
    const rows = navigateCommands([leadsSection], [], strict, undefined, [
      ...VIEWS,
      stale,
    ])
    const rowTitles = rows.map((row) => row.title)
    expect(rowTitles).toContain('My open leads')
    expect(rowTitles).not.toContain('Old templates')
    expect(
      pageViewCommands([stale], {
        doctype: '',
        group: 'Leads',
        rank: 352,
        resolve: strict,
      }),
    ).toEqual([])
    expect(warn).toHaveBeenCalled()
    warn.mockRestore()
  })
})

describe("a list page's pinned views", () => {
  const page = (current) =>
    pageViewCommands(VIEWS, {
      doctype: 'CRM Lead',
      current,
      group: 'Leads',
      rank: 352,
      resolve,
    })

  it("come first in the page's group, the open one left out", () => {
    expect(page().map((row) => [row.title, row.group, row.subtitle])).toEqual([
      ['My open leads', 'Leads', 'View'],
      ['Hot leads', 'Leads', 'View'],
    ])
    expect(page('v1').map((row) => row.title)).toEqual(['Hot leads'])
    const scope = {
      id: 'scope-CRM Lead',
      title: 'Search in Leads',
      group: 'Leads',
      rank: 351,
    }
    expect(titles(groupCommands([scope, ...page()], ''))).toEqual([
      ['Leads', ['My open leads', 'Hot leads', 'Search in Leads']],
    ])
  })

  it('show three at most, and run as the Navigate row for Recent', () => {
    const many = Array.from({ length: 5 }, (_, i) =>
      view(`p${i}`, `Pinned ${i}`, { pinned: 1 }),
    )
    const rows = pageViewCommands(many, {
      doctype: 'CRM Lead',
      group: 'Leads',
      rank: 352,
      resolve,
    })
    expect(rows).toHaveLength(3)
    expect(rows[0].recentId).toBe('navigate-/leads?view=p0')
    expect(getRecentItem(rows[0], 'navigation')).toEqual({
      command: 'navigate-/leads?view=p0',
    })
  })

  it("count toward a phone page group's four top rows", () => {
    const actions = ['New Lead', 'Filter list', 'Sort by', 'Edit columns'].map(
      (title, i) => ({ id: `a${i}`, title, primary: i < 2 }),
    )
    const scope = { id: 'scope-CRM Lead', title: 'Search in Leads' }
    const group = { title: 'Leads', items: [...page(), scope, ...actions] }
    expect(capPageGroup(group).items.map((item) => item.title)).toEqual([
      'My open leads',
      'Hot leads',
      'Search in Leads',
      'New Lead',
      'More actions',
    ])
  })
})

describe('what a palette run adds to Recent', () => {
  it('records records and commands that run the same from any page', () => {
    const record = {
      id: 'record-CRM Lead-L-1',
      title: 'Asha',
      record: { doctype: 'CRM Lead', name: 'L-1' },
    }
    expect(getRecentItem(record, 'record')).toEqual({
      doctype: 'CRM Lead',
      name: 'L-1',
      title: 'Asha',
    })
    for (const [id, type] of [
      ['navigate-/crm/leads', 'navigation'],
      ['navigate-doctype-ToDo', 'doctype'],
      ['create-lead', 'create'],
      ['settings-brand-flat', 'settings'],
      ['user-menu-theme-dark-flat', 'account'],
    ])
      expect(getRecentItem({ id }, type)).toEqual({ command: id })
  })

  it('leaves out page actions, scoped and typed rows, Ask Flow, levels and Log out', () => {
    for (const [command, type] of [
      [{ id: 'list-filters-CRM Lead' }, 'contextual'],
      [{ id: 'scope-CRM Lead' }, 'scope'],
      [{ id: 'find-in-list' }, 'find'],
      [{ id: 'create-type-CRM Lead' }, 'create-type'],
      [{ id: 'ask-flow' }, 'ask-flow'],
      [{ id: 'upcoming-task-T-1' }, 'upcoming'],
      [{ id: 'activity-1' }, 'activity'],
      [{ id: 'settings', children: () => [] }, 'settings'],
      [{ id: 'user-menu-log-out' }, 'account'],
    ])
      expect(getRecentItem(command, type)).toBe(null)
  })

  it('saves after the run without waiting, and keeps the server merge', async () => {
    const user = 'save@example.com'
    reply = () =>
      Promise.resolve([
        { command: 'create-deal', used_at: Date.now() + 5 },
        { command: 'create-lead', used_at: 1 },
      ])
    requests.length = 0
    recordRecent(user, { command: 'create-lead' })
    expect(readRecent(user).map((item) => item.command)).toEqual([
      'create-lead',
    ])
    expect(requests).toEqual([
      {
        url: 'crm.api.search.ui.save_recent_items',
        method: 'POST',
        params: {
          items: [{ command: 'create-lead', used_at: expect.any(Number) }],
        },
      },
    ])
    await flush()
    expect(readRecent(user).map((item) => item.command)).toEqual([
      'create-deal',
      'create-lead',
    ])
  })

  it('keeps the list here when the save fails, once, without retrying', async () => {
    const user = 'offline@example.com'
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    reply = () => Promise.reject(new Error('offline'))
    requests.length = 0
    recordRecent(user, { command: 'create-task' })
    await flush()
    expect(requests).toHaveLength(1)
    expect(readRecent(user).map((item) => item.command)).toEqual([
      'create-task',
    ])
    warn.mockRestore()
  })
})

describe('Recent rows', () => {
  const theme = {
    id: 'user-menu-theme-dark-flat',
    title: 'Theme: Dark',
    icon: 'moon',
    group: 'Account',
    hideWhenEmpty: true,
    perform: () => {},
  }
  const createLead = {
    id: 'create-lead',
    title: 'Create Lead',
    icon: 'plus',
    group: 'Create',
  }
  const leadsView = {
    id: 'navigate-/leads?view=v1',
    title: 'My open leads',
    value: 'Leads',
    subtitle: 'View',
    savedView: true,
    icon: 'list-filter',
    group: 'Navigate',
    to: { name: 'Leads' },
  }
  const lead = { doctype: 'CRM Lead', name: 'L-1' }
  const gone = { doctype: 'CRM Lead', name: 'L-9' }

  const rows = (items, extra = {}) =>
    recentRows(items, {
      commands: [theme, createLead, leadsView],
      titles: new Map([[recordTitleKey(lead), 'Asha Rao']]),
      asked: new Set([recordTitleKey(lead), recordTitleKey(gone)]),
      ...extra,
    })

  it('draws records and commands in one list, each like its own row', () => {
    const drawn = rows([
      { command: 'user-menu-theme-dark' },
      lead,
      { command: 'create-lead' },
      { command: 'navigate-/leads?view=v1' },
    ])
    expect(
      drawn.map((row) => [row.title, row.subtitle, row.icon, row.group]),
    ).toEqual([
      ['Theme: Dark', 'Command', 'moon', 'Recent'],
      ['Asha Rao', 'Lead', expect.anything(), 'Recent'],
      ['Create Lead', 'Command', 'plus', 'Recent'],
      ['My open leads', 'View', 'list-filter', 'Recent'],
    ])
    expect(drawn[0].hideWhenEmpty).toBe(false)
    expect(drawn[0].perform).toBe(theme.perform)
    expect(drawn[3].value).toBeUndefined()
    expect(drawn[1].to).toBeTruthy()
    expect(new Set(drawn.map((row) => row.id)).size).toBe(4)
  })

  it('drops a command that is gone and a record the server no longer returns', () => {
    expect(
      rows([{ command: 'page-removed' }, gone, lead]).map((row) => row.title),
    ).toEqual(['Asha Rao'])
  })

  it('draws a record opened since the last answer with the title it had', () => {
    const fresh = { doctype: 'CRM Deal', name: 'D-1', title: 'Openwave' }
    const loaded = { doctype: 'CRM Deal', name: 'D-2' }
    const untitled = { doctype: 'CRM Deal', name: 'D-3' }
    const drawn = rows([fresh, loaded, untitled], {
      titleOf: (item) => (item.name === 'D-2' ? 'Delta Robotics' : null),
    })
    expect(drawn.map((row) => row.title)).toEqual([
      'Openwave',
      'Delta Robotics',
    ])
  })
})
