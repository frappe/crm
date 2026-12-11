const palette = await import('@/composables/useCommandPalette')
const phone = await import('@/components/CommandPalette/phoneLayout')
const text = await import('@/components/CommandPalette/typedTextCommands')

const row = (id, fields = {}) => ({ id, title: id, ...fields })
const titles = (groups) =>
  groups.map((group) => [group.title, group.items.map((item) => item.title)])

beforeEach(() => {
  window.doctype_slugs = { 'crm-lead': 'CRM Lead', 'crm-deal': 'CRM Deal' }
  palette.commandPaletteScope.value = null
  palette.commandPaletteQuery.value = ''
})

describe('phone palette before any text', () => {
  const page = {
    title: 'Leads',
    items: [
      row('scope-CRM Lead', { title: 'Search in Leads' }),
      row('New Lead', { primary: true }),
      row('Open in Desk'),
      row('Switch view', { children: async () => [] }),
      row('Filter list', { primary: true, children: async () => [] }),
      row('Sort by', { primary: true, children: async () => [] }),
      row('Refresh list'),
    ],
  }
  const groups = [
    { title: 'Upcoming', items: [row('Call back')] },
    page,
    {
      title: 'Recent',
      items: ['a', 'b', 'c', 'd', 'e', 'f'].map((id) => row(id)),
    },
    { title: 'Create', items: [row('Create Lead'), row('Create Deal')] },
    { title: 'Navigate', items: [row('Home'), row('Leads')] },
    {
      title: 'Account',
      items: [row('settings', { title: 'Settings', children: async () => [] })],
    },
  ]

  it('lists Recent (5), Upcoming, the page top actions, then More', () => {
    expect(titles(phone.getPhoneEmptyGroups(groups))).toEqual([
      ['Recent', ['a', 'b', 'c', 'd', 'e']],
      ['Upcoming', ['Call back']],
      [
        'Leads',
        [
          'Search in Leads',
          'New Lead',
          'Filter list',
          'Sort by',
          'More actions',
        ],
      ],
      ['More', ['Create', 'Go to', 'Settings']],
    ])
  })

  it('puts the rest of the page behind More actions, a level in page order', async () => {
    const more = phone.capPageGroup(page).items.at(-1)
    expect(more).toMatchObject({ title: 'More actions', level: true })
    expect(
      (await more.children()).map((item) => [item.title, item.group]),
    ).toEqual([
      ['Open in Desk', ''],
      ['Switch view', ''],
      ['Refresh list', ''],
    ])
  })

  it('keeps a short page group whole, and fills from the page past a disabled row', () => {
    const short = { title: 'Lead', items: page.items.slice(0, 5) }
    expect(phone.capPageGroup(short)).toBe(short)
    const record = {
      title: 'Lead',
      items: [
        row('scope-CRM Lead'),
        row('Change status'),
        row('Convert', { disabled: true }),
        row('Open details'),
        row('Send email'),
        row('Follow up'),
      ],
    }
    expect(phone.capPageGroup(record).items.map((item) => item.title)).toEqual([
      'scope-CRM Lead',
      'Change status',
      'Open details',
      'Send email',
      'More actions',
    ])
  })

  it('opens Create and Go to as levels of their whole lists', async () => {
    const [create, goTo, settings] = phone
      .getPhoneEmptyGroups(groups)
      .at(-1).items
    expect((await create.children()).map((item) => item.title)).toEqual([
      'Create Lead',
      'Create Deal',
    ])
    expect((await goTo.children()).map((item) => item.title)).toEqual([
      'Home',
      'Leads',
    ])
    expect([create.level, goTo.level, settings.level]).toEqual([
      true,
      true,
      true,
    ])
  })
})

describe('which rows open a sheet', () => {
  const options = (count, fields = {}) =>
    Array.from({ length: count }, (_, index) => row(`o${index}`, fields))

  it('a short list of plain options is a sheet', () => {
    expect(phone.isSheetList({}, options(3))).toBe(true)
    expect(phone.isSheetList({}, options(7))).toBe(true)
  })

  it('a long list, or one whose rows go deeper, is a level', () => {
    expect(phone.isSheetList({}, options(8))).toBe(false)
    expect(
      phone.isSheetList({}, options(2, { children: async () => [] })),
    ).toBe(false)
  })

  it('a row may ask for either', () => {
    expect(phone.isSheetList({ options: true }, options(12))).toBe(true)
    expect(phone.isSheetList({ level: true }, options(2))).toBe(false)
  })

  it("the typed text's other types are a sheet while few, a level when many", async () => {
    const rows = ['CRM Lead', 'CRM Deal'].map((doctype) => ({
      doctype,
      can_create: true,
    }))
    const command = text.createTextCommand('Acme', 'CRM Lead', rows, vi.fn())
    const others = command.tab.command
    expect(others.title).toBe('New "Acme"')
    expect(phone.isSheetList(others, await others.children())).toBe(true)
    expect(phone.isSheetList(others, options(8))).toBe(false)
  })
})

describe('phone palette with text', () => {
  const ask = row('ask-flow', { title: 'Ask Flow: sharma', question: 'sharma' })
  const find = row('find-in-list', {
    title: 'Find "sharma" in Leads',
    doctype: 'CRM Lead',
    to: { name: 'Leads', query: { lead_name: '["like","%sharma%"]' } },
    pinned: true,
    shortcut: { key: 'Enter', shift: true },
  })
  const groups = [
    { title: 'Records', items: [row('Olga Sharma'), row('Lucia Sharma')] },
    { title: 'Ask', items: [ask] },
  ]

  it('asks Flow first across all types; See all ends the records', () => {
    const shown = phone.getPhoneResultGroups(groups, { ask, find, scope: null })
    expect(titles(shown)).toEqual([
      ['', ['Ask Flow about "sharma"']],
      ['Records', ['Olga Sharma', 'Lucia Sharma', 'See all in Leads']],
    ])
    expect(shown[1].items.at(-1)).toMatchObject({
      quiet: true,
      chevron: true,
      pinned: false,
      shortcut: undefined,
      to: find.to,
    })
  })

  it('inside a scope, names the records after it and asks Flow last', () => {
    const shown = phone.getPhoneResultGroups(groups, {
      ask,
      find,
      scope: 'CRM Lead',
    })
    expect(titles(shown)).toEqual([
      ['Leads', ['Olga Sharma', 'Lucia Sharma', 'See all in Leads']],
      ['', ['Ask Flow about "sharma"']],
    ])
    expect(shown[0].name).toBe('Records')
  })

  it('with no records, See all still shows, after the other rows', () => {
    const create = { title: 'Create', items: [row('New lead "zz"')] }
    expect(
      titles(
        phone.getPhoneResultGroups([create], { ask: null, find, scope: null }),
      ),
    ).toEqual([
      ['Create', ['New lead "zz"']],
      ['', ['See all in Leads']],
    ])
  })
})

describe("the field's x and Backspace", () => {
  it('clear the text first, then leave the scope', () => {
    expect(phone.getClearTarget('sharma', 'CRM Lead')).toBe('text')
    expect(phone.getClearTarget('', 'CRM Lead')).toBe('scope')
    expect(phone.getClearTarget('', null)).toBe(null)
  })
})

describe('a level opened with its loaded rows', () => {
  it('pushes the title, placeholder and rows, and empties the text', async () => {
    palette.commandPaletteQuery.value = 'x'
    await palette.openChildren(
      {
        title: 'Filter list',
        placeholder: 'Filter by field',
        children: async () => [row('Status')],
      },
      palette.openCommandPaletteLevel,
    )
    expect(palette.commandPaletteLevel.value).toMatchObject({
      title: 'Filter list',
      placeholder: 'Filter by field',
    })
    expect(palette.commandPaletteQuery.value).toBe('')
    palette.backCommandPalette()
    expect(palette.commandPaletteLevel.value).toBe(null)
  })

  it('or hands them to another opener, a sheet', async () => {
    const open = vi.fn()
    const command = { title: 'Theme', children: async () => [row('Dark')] }
    await palette.openChildren(command, open)
    expect(open).toHaveBeenCalledWith(command, [row('Dark')])
    expect(palette.commandPaletteDepth.value).toBe(0)
  })
})

describe('the phone layer above the keyboard', () => {
  it('takes the visible screen top and height while active', async () => {
    const { createApp, h, nextTick, ref } = await import('vue')
    const viewport = Object.assign(new EventTarget(), {
      height: 844,
      offsetTop: 0,
    })
    vi.stubGlobal('visualViewport', viewport)
    const { useVisibleBox } = await import(
      '@/components/CommandPalette/useVisibleBox'
    )
    const active = ref(false)
    let box
    const app = createApp({
      setup() {
        box = useVisibleBox(() => active.value)
        return () => h('div')
      },
    })
    app.mount(document.createElement('div'))
    expect(box.value).toBe(undefined)
    active.value = true
    await nextTick()
    expect(box.value).toEqual({ top: '0px', height: '844px' })
    Object.assign(viewport, { height: 500, offsetTop: 40 })
    viewport.dispatchEvent(new Event('resize'))
    expect(box.value).toEqual({ top: '40px', height: '500px' })
    app.unmount()
    vi.unstubAllGlobals()
  })
})
