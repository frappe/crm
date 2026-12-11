const answers = {}
const requests = []
vi.mock('frappe-ui', async (importOriginal) => ({
  ...(await importOriginal()),
  frappeRequest: vi.fn((options) => {
    requests.push(options)
    return new Promise((resolve) => {
      answers[`${options.method} ${options.params?.query}`] = resolve
    })
  }),
}))

const palette = await import('@/composables/useCommandPalette')
const { matchedAlias, markQuery, scoreCommand } = await import(
  '@/utils/commandPalette'
)
const scope = await import('@/components/CommandPalette/paletteScope')
const { createPaletteSearch } = await import(
  '@/components/CommandPalette/paletteSearch'
)
const { getPaletteHints, getTabLabel } = await import(
  '@/components/CommandPalette/paletteHints'
)
const { getExactIdRow, recordAliases, recordCommands } = await import(
  '@/components/CommandPalette/recordRows'
)
const text = await import('@/components/CommandPalette/typedTextCommands')
const { navigateCommands } = await import(
  '@/components/CommandPalette/navigateCommands'
)

const flush = () => new Promise((resolve) => setTimeout(resolve))
const ROWS = [
  {
    doctype: 'CRM Lead',
    title_field: 'lead_name',
    in_record_search: true,
    can_create: true,
  },
  {
    doctype: 'CRM Deal',
    title_field: 'organization',
    in_record_search: true,
    can_create: true,
  },
  {
    doctype: 'Contact',
    title_field: 'full_name',
    in_record_search: true,
    can_create: false,
  },
  {
    doctype: 'CRM Organization',
    title_field: 'organization_name',
    in_record_search: true,
    can_create: true,
  },
  {
    doctype: 'ToDo',
    title_field: 'description',
    in_record_search: false,
    can_create: true,
    create_text_field: null,
  },
]
const OTHER_ROWS = [
  { doctype: 'Item', can_create: true, create_text_field: 'item_name' },
  { doctype: 'HD Ticket', can_create: true, create_text_field: 'subject' },
  { doctype: 'Role', can_create: true, create_text_field: '__newname' },
  { doctype: 'Item Price', can_create: false, create_text_field: 'item_code' },
]

beforeEach(() => {
  window.doctype_slugs = {
    'crm-lead': 'CRM Lead',
    'crm-deal': 'CRM Deal',
    todo: 'ToDo',
  }
  palette.commandPaletteScope.value = null
  palette.commandPaletteQuery.value = ''
  requests.length = 0
})

describe('scope state', () => {
  it('a scope starts its text afresh; leaving it keeps the text', () => {
    palette.commandPaletteQuery.value = 'deal'
    palette.setCommandPaletteScope('CRM Deal')
    expect(palette.commandPaletteScope.value).toBe('CRM Deal')
    expect(palette.commandPaletteQuery.value).toBe('')
    palette.commandPaletteQuery.value = 'sharma'
    expect(palette.clearCommandPaletteScope()).toBe(true)
    expect(palette.commandPaletteScope.value).toBe(null)
    expect(palette.commandPaletteQuery.value).toBe('sharma')
    expect(palette.clearCommandPaletteScope()).toBe(false)
  })

  it('only a doctype that search_records finds can be a scope', () => {
    expect(scope.canScope(ROWS, 'CRM Deal')).toBe(true)
    expect(scope.canScope(ROWS, 'ToDo')).toBe(false)
    expect(scope.canScope(ROWS, 'Unknown')).toBe(false)
    expect(scope.canScope([], 'CRM Lead')).toBe(false)
  })

  it('reads the doctype of a list or record page', () => {
    expect(scope.getPageDoctype({ name: 'Leads', params: {} })).toBe('CRM Lead')
    expect(
      scope.getPageDoctype({ name: 'Deal', params: { dealId: 'D-1' } }),
    ).toBe('CRM Deal')
    expect(
      scope.getPageDoctype({ name: 'Generic List', params: { slug: 'todo' } }),
    ).toBe('ToDo')
    expect(scope.getPageDoctype({ name: 'Dashboard', params: {} })).toBe(null)
  })

  it('entry a: the page row narrows the search on Enter, and stays open', async () => {
    const command = scope.scopeCommand('CRM Lead', { group: 'Leads' })
    expect(command).toMatchObject({
      title: 'Search in Leads',
      group: 'Leads',
      keepOpen: true,
    })
    palette.commandPaletteQuery.value = 'x'
    command.perform()
    expect(palette.commandPaletteScope.value).toBe('CRM Lead')
    expect(palette.commandPaletteQuery.value).toBe('')
  })

  it('entry b: typing a type name adds its row just below the Navigate row', () => {
    const leads = {
      title: 'Leads',
      group: 'Navigate',
      doctype: 'CRM Lead',
      aliases: ['CRM Lead'],
      weight: 0.7,
      tab: scope.scopeTab('CRM Lead'),
    }
    const command = scope.typedScopeCommand([leads], 'lead')
    const score = scoreCommand(leads, 'lead')
    expect(command).toMatchObject({
      group: 'Navigate',
      title: 'Search in Leads',
    })
    expect(command.rank).toBeLessThan(score)
    expect(command.rank).toBeGreaterThan(score - 1)
    expect(scope.typedScopeCommand([leads], 'crm lead').title).toBe(
      'Search in Leads',
    )
    // letters scattered through "Leads" are not its name
    expect(scope.typedScopeCommand([leads], 'lds')).toBe(null)
    expect(scope.typedScopeCommand([{ ...leads, tab: null }], 'lead')).toBe(
      null,
    )
  })

  it('a scope with no recent records shows a hint row that runs nothing', () => {
    expect(scope.scopeHintCommand('CRM Deal')).toMatchObject({
      title: 'Type to search deals',
      disabled: true,
    })
  })

  it('entry c: Tab on a type row narrows the search', () => {
    const tab = scope.scopeTab('CRM Deal')
    expect(tab.label).toBe('Search in Deals')
    tab.run()
    expect(palette.commandPaletteScope.value).toBe('CRM Deal')
  })
})

describe('scoped record search', () => {
  it('asks one doctype by POST, 20 rows, and no activity', () => {
    const search = createPaletteSearch('a@b.c')
    search.search('Sharma', 'CRM Deal')
    expect(requests).toEqual([
      {
        url: 'crm.api.command_palette.search_records',
        method: 'POST',
        params: {
          query: 'sharma',
          doctypes: ['CRM Deal'],
          limit: 20,
          suggest: true,
        },
      },
    ])
  })

  it('keys its answers by scope: an unscoped answer never shows in a scope', async () => {
    const search = createPaletteSearch('a@b.c')
    search.search('sharma')
    answers['GET sharma']([
      { doctype: 'CRM Lead', name: 'L-1', title: 'Kwame Sharma' },
    ])
    await flush()
    expect(search.records('sharma')).toHaveLength(1)
    expect(search.records('sharma', 'CRM Deal')).toEqual([])
    expect(search.isSearchingRecords('sharma', 'CRM Deal')).toBe(true)
    search.search('sharma', 'CRM Deal')
    answers['POST sharma']([
      { doctype: 'CRM Deal', name: 'D-1', title: 'Sharma Textiles' },
    ])
    await flush()
    expect(search.records('sharma', 'CRM Deal').map((row) => row.name)).toEqual(
      ['D-1'],
    )
  })

  it("lists a scope's recent records before any text, from the cached answer", async () => {
    const search = createPaletteSearch('a@b.c')
    search.search('')
    answers['GET ']({
      recent: [
        { doctype: 'CRM Lead', name: 'L-1', title: 'A' },
        { doctype: 'CRM Deal', name: 'D-1', title: 'B' },
      ],
      recent_items: [
        { doctype: 'CRM Lead', name: 'L-1', used_at: 2 },
        { doctype: 'CRM Deal', name: 'D-1', used_at: 1 },
        { command: 'create-deal', used_at: 3 },
      ],
      upcoming: [],
    })
    await flush()
    requests.length = 0
    expect(search.recent('CRM Deal').items.map((row) => row.name)).toEqual([
      'D-1',
    ])
    search.search('', 'CRM Deal')
    expect(requests).toEqual([])
  })
})

describe('Tab rule', () => {
  const leads = {
    title: 'Leads',
    to: { name: 'Leads' },
    tab: scope.scopeTab('CRM Lead'),
  }

  it("runs the highlighted row's own Tab action, else Ask Flow", () => {
    expect(getTabLabel(leads, true)).toBe('Search in Leads')
    expect(getTabLabel({ title: 'Settings' }, true)).toBe('Ask Flow')
    expect(getTabLabel({ title: 'Settings' }, false)).toBe(null)
    expect(getTabLabel(null, true)).toBe('Ask Flow')
  })

  it('the footer follows the highlighted row', () => {
    const labels = (options) =>
      getPaletteHints({ newTabKey: 'Ctrl', ...options }).map((hint) =>
        [...hint.keys, hint.label].join(' '),
      )
    expect(labels({ active: leads, canAsk: true })).toEqual([
      '↑ ↓ Navigate',
      '↵ Select',
      'Tab Search in Leads',
      'Ctrl ↵ New tab',
      'esc Close',
    ])
    expect(labels({ active: { title: 'x' }, canAsk: true })).toContain(
      'Tab Ask Flow',
    )
    expect(labels({ scope: 'CRM Lead', query: '' })).toEqual([
      '↑ ↓ Navigate',
      '↵ Select',
      '⌫ All records',
      'esc Back',
    ])
  })
})

describe('Find row', () => {
  const usable = () => true

  it('targets the scope, else the page, else Leads', () => {
    expect(text.getTextDoctype('CRM Deal', 'Contact', usable)).toBe('CRM Deal')
    expect(text.getTextDoctype(null, 'Contact', usable)).toBe('Contact')
    expect(text.getTextDoctype(null, null, usable)).toBe('CRM Lead')
    expect(
      text.getTextDoctype(null, 'ToDo', (doctype) => doctype !== 'ToDo'),
    ).toBe('CRM Lead')
  })

  it('opens the list with its title field like the text, pinned', () => {
    const command = text.findCommand(' sharma ', 'CRM Deal', ROWS)
    expect(command).toMatchObject({
      title: 'Find "sharma" in Deals',
      pinned: true,
      shortcut: { key: 'Enter', shift: true },
      to: {
        name: 'Deals',
        query: { organization: '["like","%sharma%"]' },
      },
    })
    expect(text.findCommand('s', 'CRM Deal', ROWS)).toBe(null)
  })

  it('is drawn under the list, not ranked into it', () => {
    palette.setCommandPaletteProvider(() => [
      { id: 'a', title: 'Alpha', group: 'Records' },
      { id: 'find', title: 'Find', pinned: true },
    ])
    expect(
      palette.commandPaletteGroups.value.flatMap((g) => g.items),
    ).toHaveLength(1)
    expect(palette.commandPalettePinned.value.map((c) => c.id)).toEqual([
      'find',
    ])
    expect(palette.commandPaletteItems.value.at(-1).id).toBe('find')
  })
})

describe('why it matched', () => {
  it('shows the alias that holds the text when the title does not, cut around it', () => {
    const row = {
      doctype: 'CRM Lead',
      name: 'L-1',
      title: 'Fatima Reddy',
      email: 'fatima@x.io',
      mobile_no: '+91 98450 12276',
    }
    const [command] = recordCommands([row], '98450')
    expect(recordAliases(row)).toEqual([
      'fatima@x.io',
      '+91 98450 12276',
      'L-1',
    ])
    expect(matchedAlias(command, '98450')).toBe('+91 98450 12276')
    expect(matchedAlias({ ...command, title: 'Sharma' }, 'sharma')).toBe(null)
    expect(
      matchedAlias({ title: 'X', aliases: ['a'.repeat(60) + 'zz'] }, 'zz'),
    ).toBe('…' + 'a'.repeat(24) + 'zz')
  })

  it('shows a Navigate row its doctype name, never a keyword blob', () => {
    const leads = {
      title: 'Leads',
      keywords: 'go open Leads',
      aliases: ['CRM Lead'],
    }
    expect(matchedAlias(leads, 'crm lead')).toBe('CRM Lead')
    expect(matchedAlias(leads, 'go open')).toBe(null)
    expect(scoreCommand(leads, 'crm lead')).toBeGreaterThan(0)
  })

  it('marks every hit of the text, ignoring case, as plain text parts', () => {
    expect(markQuery('Ab <b>ab</b>', 'AB')).toEqual([
      { text: 'Ab', marked: true },
      { text: ' <b>', marked: false },
      { text: 'ab', marked: true },
      { text: '</b>', marked: false },
    ])
  })

  it('gives sidebar and doctype rows their doctype as an alias', () => {
    const sections = [
      {
        key: 'main',
        name: 'All Views',
        hideLabel: true,
        views: [
          { label: 'Leads', icon: 'list', to: { name: 'Leads' } },
          {
            label: 'Hot',
            icon: 'list',
            to: { name: 'Leads', query: { view: 'v1' } },
          },
        ],
      },
    ]
    const resolve = (to) => `/${to.name}${to.query?.view || ''}`
    const doctypeOf = (to) => (to.name === 'Leads' ? 'CRM Lead' : null)
    const [leads, hot, todo] = navigateCommands(
      sections,
      [{ doctype: 'ToDo' }],
      resolve,
      doctypeOf,
    )
    expect(leads).toMatchObject({ doctype: 'CRM Lead', aliases: ['CRM Lead'] })
    expect(hot.aliases).toBeUndefined()
    expect(todo).toMatchObject({ doctype: 'ToDo', aliases: ['ToDo'] })
  })
})

describe('create from typed text', () => {
  it('offers a create only once the text has its own answer, with 2 rows or fewer', () => {
    expect(text.shouldOfferCreate('Acme', 0, true)).toBe(true)
    expect(text.shouldOfferCreate('Acme', 2, true)).toBe(true)
    expect(text.shouldOfferCreate('Acme', 3, true)).toBe(false)
    expect(text.shouldOfferCreate('Acme', 0, false)).toBe(false)
    expect(text.shouldOfferCreate('A', 0, true)).toBe(false)
  })

  it('creates only what the user may create', () => {
    expect(text.canCreateFromText('CRM Deal', ROWS)).toBe(true)
    expect(text.canCreateFromText('Contact', ROWS)).toBe(false)
    expect(text.canCreateFromText('ToDo', ROWS)).toBe(false)
  })

  it("fills each type's name field from the text", () => {
    expect(text.getCreateValues('CRM Lead', 'Acme Robotics Inc')).toEqual({
      first_name: 'Acme',
      last_name: 'Robotics Inc',
    })
    expect(text.getCreateValues('Contact', 'Joseph')).toEqual({
      first_name: 'Joseph',
    })
    expect(text.getCreateValues('CRM Deal', 'Acme')).toEqual({
      organization_name: 'Acme',
    })
    expect(text.getCreateValues('CRM Organization', 'Acme')).toEqual({
      organization_name: 'Acme',
    })
    expect(text.getCreateValues('CRM Task', 'Call')).toEqual({ title: 'Call' })
  })

  it('picks the type and leaves out an ID typed in full', () => {
    const base = {
      text: 'Acme',
      records: [],
      isSettled: true,
      scope: null,
      pageDoctype: null,
      rows: ROWS,
      create: vi.fn(),
    }
    expect(text.getCreateTextCommand(base).id).toBe('create-text-CRM Lead')
    expect(
      text.getCreateTextCommand({ ...base, pageDoctype: 'CRM Deal' }).id,
    ).toBe('create-text-CRM Deal')
    expect(
      text.getCreateTextCommand({ ...base, pageDoctype: 'Contact' }).id,
    ).toBe('create-text-CRM Lead')
    expect(text.getCreateTextCommand({ ...base, scope: 'Contact' })).toBe(null)
    expect(
      text.getCreateTextCommand({
        ...base,
        text: 'D-1',
        records: [{ doctype: 'CRM Deal', name: 'D-1', title: 'Initech' }],
      }),
    ).toBe(null)
    expect(text.getCreateTextCommand({ ...base, isSettled: false })).toBe(null)
  })

  it('one row; Tab lists the other creatable types with the same text', async () => {
    const create = vi.fn()
    const command = text.createTextCommand('Acme', 'CRM Lead', ROWS, create)
    expect(command).toMatchObject({
      title: 'New lead "Acme"',
      group: 'Create',
      keys: ['Tab'],
    })
    expect(command.tab).toMatchObject({ label: 'Other types', drill: true })
    command.perform()
    expect(create).toHaveBeenCalledWith('CRM Lead', { first_name: 'Acme' })
    await command.tab.run()
    expect(palette.commandPaletteBreadcrumbs.value).toEqual(['New "Acme"'])
    expect(palette.commandPaletteItems.value.map((item) => item.title)).toEqual(
      ['New deal "Acme"', 'New organization "Acme"'],
    )
    palette.backCommandPalette()
  })
})

describe('create any type from typed text', () => {
  const rows = [...ROWS, ...OTHER_ROWS]

  it('creates a type whose form takes the text, and fills its field', () => {
    expect(text.canCreateFromText('Item', rows)).toBe(true)
    expect(text.canCreateFromText('Role', rows)).toBe(true)
    expect(text.canCreateFromText('ToDo', rows)).toBe(false)
    expect(text.canCreateFromText('Item Price', rows)).toBe(false)
    expect(text.getCreateValues('Item', ' Bolt ', rows)).toEqual({
      item_name: 'Bolt',
    })
    expect(text.getCreateValues('Role', 'Auditor', rows)).toEqual({
      __newname: 'Auditor',
    })
    expect(text.getCreateValues('ToDo', 'Call', rows)).toEqual({})
  })

  it("uses the page's type, so an Item list offers a new item", () => {
    const command = text.getCreateTextCommand({
      text: 'Bolt',
      records: [],
      isSettled: true,
      scope: null,
      pageDoctype: 'Item',
      rows,
      create: vi.fn(),
    })
    expect(command.title).toBe('New item "Bolt"')
  })

  it('names a type as a noun in a sentence, keeping acronyms', () => {
    expect(text.getSentenceNoun('HD Ticket')).toBe('HD ticket')
    expect(text.getSentenceNoun('Item Group')).toBe('item group')
    expect(text.getSentenceNoun('CRM Lead')).toBe('lead')
    expect(text.getSentenceNoun('ToDo')).toBe('ToDo')
  })

  it("lists CRM's types first, then the others by name", () => {
    expect(text.getOtherTypes('CRM Lead', rows)).toEqual([
      'CRM Deal',
      'CRM Organization',
      'HD Ticket',
      'Item',
      'Role',
    ])
  })

  it('Other types is a palette level that typing filters and caps', async () => {
    const many = Array.from({ length: 100 }, (_, index) => ({
      doctype: `Zone ${String(index).padStart(3, '0')}`,
      can_create: true,
      create_text_field: 'zone_name',
    }))
    const create = vi.fn()
    const command = text.createTextCommand(
      'Acme',
      'CRM Lead',
      [...rows, ...many],
      create,
    )
    await command.tab.run()
    const titles = () =>
      palette.commandPaletteItems.value.map((item) => item.title)
    expect(titles()).toHaveLength(2 + text.OTHER_TYPES_LIMIT + 1)
    expect(titles().at(-1)).toBe(
      `Type to find ${3 + 100 - text.OTHER_TYPES_LIMIT} more types`,
    )
    expect(titles().slice(0, 3)).toEqual([
      'New deal "Acme"',
      'New organization "Acme"',
      'New HD ticket "Acme"',
    ])
    palette.commandPaletteQuery.value = 'item'
    expect(titles()).toEqual(['New item "Acme"'])
    palette.commandPaletteQuery.value = 'zone 09'
    expect(titles()).toHaveLength(10)
    palette.commandPaletteItems.value
      .find((item) => item.title === 'New zone 090 "Acme"')
      .perform()
    expect(create).toHaveBeenCalledWith('Zone 090', { zone_name: 'Acme' })
    palette.backCommandPalette()
  })

  it('names the doctype under rows whose noun another type shares', async () => {
    const shared = [
      ...rows,
      { doctype: 'Territory', can_create: true, create_text_field: 'name1' },
      {
        doctype: 'CRM Territory',
        can_create: true,
        create_text_field: 'name2',
      },
      { doctype: 'Deal', can_create: true, create_text_field: 'name3' },
    ]
    expect([...text.getSharedNouns(shared)]).toEqual(['territory', 'deal'])
    expect(
      text
        .createTypeCommands('create territ', shared)
        .map((row) => [row.title, row.subtitle]),
    ).toEqual([
      ['Create Territory', 'Territory'],
      ['Create Territory', 'CRM Territory'],
    ])
    await text.createTextCommand('Acme', 'CRM Lead', shared, vi.fn()).tab.run()
    const rowsShown = palette.commandPaletteItems.value
    expect(
      rowsShown.find((row) => row.id === 'create-text-Item').subtitle,
    ).toBe(undefined)
    // CRM's own type is what the noun means
    expect(
      rowsShown.find((row) => row.id === 'create-text-CRM Deal').subtitle,
    ).toBe(undefined)
    expect(
      rowsShown.find((row) => row.id === 'create-text-CRM Territory').subtitle,
    ).toBe('CRM Territory')
    palette.backCommandPalette()
  })

  it('"create item" offers Create rows for the types the user may create', () => {
    const titles = (query) =>
      text.createTypeCommands(query, rows).map((row) => row.title)
    expect(titles('create item')).toEqual(['Create Item'])
    expect(titles('new hd')).toEqual(['Create HD Ticket'])
    expect(titles('add rol')).toEqual(['Create Role'])
    // CRM's own types have their Create rows already
    expect(titles('create deal')).toEqual([])
    expect(titles('item')).toEqual([])
    expect(titles('create i')).toEqual([])
    const [row] = text.createTypeCommands('create item', rows)
    expect(row).toMatchObject({ group: 'Create', doctype: 'Item' })
    expect(row.rank).toBeLessThan(0.5)
  })
})

describe('jump by ID', () => {
  const rows = [
    { doctype: 'CRM Deal', name: 'CRM-DEAL-1', title: 'Initech' },
    { doctype: 'CRM Deal', name: 'CRM-DEAL-12', title: 'Globex' },
  ]

  it('lists the record whose ID is the text first, under Go to, with its ID', () => {
    expect(getExactIdRow(rows, ' crm-deal-1 ')).toBe(rows[0])
    const commands = recordCommands(rows, 'crm-deal-1')
    expect(commands.map((c) => [c.group, c.title])).toEqual([
      ['Go to', 'Initech'],
      ['Records', 'Globex'],
    ])
    expect(commands[0].rank).toBeGreaterThan(10000)
    expect(matchedAlias(commands[0], 'crm-deal-1')).toBe('CRM-DEAL-1')
  })

  it('record rows are links to the record', () => {
    const [command] = recordCommands(rows, 'x')
    expect(command.to).toEqual({
      name: 'Deal',
      params: { dealId: 'CRM-DEAL-1' },
    })
  })
})
