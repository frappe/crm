import { ref } from 'vue'
import { SHORTCUTS } from '@/utils/shortcuts'

const linkedListActions = vi.hoisted(() => ({
  createLinkedRecord: vi.fn(),
  showLinkExisting: vi.fn(),
  unlinkRecord: vi.fn(),
  getUnlinkLabel: (linkedList, permissions) =>
    permissions?.write ? 'Remove from vendor' : '',
}))
vi.mock('@/components/GenericRecord/linkedListActions', () => linkedListActions)

const { genericRecordCommands } = await import(
  '@/components/CommandPalette/genericRecordCommands'
)

function context(overrides = {}) {
  return {
    group: 'Vendor',
    doctype: 'Vendor',
    docname: 'V-001',
    scriptContext: { doctype: 'Vendor', docname: 'V-001', doc: {} },
    assignees: { data: [] },
    canAssign: false,
    status: {
      options: [
        { value: 'Active', label: 'Active', color: 'green' },
        { value: 'Blocked', label: 'Blocked', color: '#d92d20' },
      ],
      current: 'Active',
      canSet: true,
      set: vi.fn(),
    },
    nextActions: [],
    save: null,
    headerButtons: [],
    headerComponents: [],
    tabs: ref([{ name: 'activity', value: 'activity', label: 'Activity' }]),
    changeTabTo: vi.fn(),
    runTabAction: vi.fn(),
    quickActions: [
      { key: 'email', label: 'Email', icon: 'lucide-mail' },
      { key: 'comment', label: 'Comment', icon: 'lucide-message-square' },
      { key: 'call', label: 'Call', icon: 'lucide-phone' },
      { key: 'copyLink', label: 'Copy link', icon: 'lucide-link' },
      {
        key: 'task',
        label: 'New task',
        icon: 'lucide-square-check',
        menuOnly: true,
      },
    ],
    runQuickAction: vi.fn(),
    image: null,
    share: null,
    sections: [],
    getLinkedList: () => ({ resource: { data: null } }),
    onLinked: vi.fn(),
    logCall: null,
    insertEmailTemplate: null,
    menuActions: [
      { label: 'Copy record URL', icon: 'lucide-link', onClick: vi.fn() },
      {
        group: 'Customize',
        options: [
          { label: 'Arrange page', onClick: vi.fn() },
          {
            label: 'Edit fields',
            submenu: [{ label: 'Details', onClick: vi.fn() }],
          },
        ],
      },
      { label: 'Delete', icon: 'lucide-trash-2', onClick: vi.fn() },
    ],
    ...overrides,
  }
}

const titles = (commands) => commands.map((command) => command.title)
const find = (commands, title) => commands.find((c) => c.title === title)

describe('genericRecordCommands', () => {
  it('changes the status from a drill-in and from flat rows', async () => {
    const ctx = context()
    const commands = genericRecordCommands(ctx)
    const change = find(commands, 'Change status')
    const children = await change.children()
    expect(titles(children)).toEqual(['Active', 'Blocked'])
    expect(children.map((c) => c.checked)).toEqual([true, false])
    expect(children.every((c) => typeof c.icon === 'function')).toBe(true)

    const flat = find(commands, 'Set status: Blocked')
    expect(flat).toMatchObject({ hideWhenEmpty: true, keywords: 'Blocked' })
    flat.perform()
    expect(ctx.status.set).toHaveBeenCalledWith('Blocked')
  })

  it('has no status rows when the status cannot be set', () => {
    const status = { ...context().status, canSet: false }
    const commands = genericRecordCommands(context({ status }))
    expect(titles(commands).some((t) => /status/i.test(t))).toBe(false)
  })

  it('runs the quick actions, Copy link only once, from the … menu', () => {
    const ctx = context()
    const commands = genericRecordCommands(ctx)
    expect(titles(commands)).toEqual(
      expect.arrayContaining(['Send email', 'Add comment', 'Call', 'New task']),
    )
    expect(titles(commands)).not.toContain('Copy link')
    find(commands, 'Call').perform()
    expect(ctx.runQuickAction).toHaveBeenCalledWith('call')
  })

  it("offers a phone's Details quick action, found by its tab's name", () => {
    const ctx = context({
      quickActions: [{ key: 'details', label: 'Details', icon: 'x' }],
    })
    const details = find(genericRecordCommands(ctx), 'Open details')
    expect(details.keywords).toMatch(/go to details/)
    details.perform()
    expect(ctx.runQuickAction).toHaveBeenCalledWith('details')
  })

  it("adds the … menu's items, a section's among them, a submenu as a second step", async () => {
    const commands = genericRecordCommands(context())
    expect(titles(commands)).toContain('Copy record URL')
    expect(titles(commands)).toContain('Arrange page')
    expect(titles(commands)).not.toContain('Customize')
    expect(titles(commands)).toContain('Delete')
    const layout = find(commands, 'Edit fields')
    expect(titles(await layout.children())).toEqual(['Details'])
  })

  it("adds a script's header buttons whose condition holds; an off one greyed with its reason", () => {
    const run = vi.fn()
    const convert = vi.fn()
    const headerButtons = [
      { label: 'Create quotation', onClick: run },
      { label: 'Hidden', onClick: vi.fn(), condition: () => false },
      {
        label: 'Convert',
        onClick: convert,
        primary: true,
        disabled: true,
        tooltip: 'Lead is lost',
      },
      { group: 'More', items: [{ label: 'Archive', onClick: vi.fn() }] },
    ]
    const commands = genericRecordCommands(context({ headerButtons }))
    expect(titles(commands)).toContain('Create quotation')
    expect(titles(commands)).toContain('Archive')
    expect(titles(commands)).not.toContain('Hidden')
    expect(find(commands, 'Convert')).toMatchObject({
      disabled: true,
      subtitle: 'Lead is lost',
    })
    find(commands, 'Create quotation').perform()
    expect(run).toHaveBeenCalled()
  })

  it('goes to a tab', () => {
    const ctx = context()
    const commands = genericRecordCommands(ctx)
    find(commands, 'Go to Activity').perform()
    expect(ctx.changeTabTo).toHaveBeenCalledWith('activity')
  })

  it('lists the page top to bottom: status, header, people, sections, tabs, menu', () => {
    const ctx = context({
      canAssign: false,
      share: vi.fn(),
      save: vi.fn(),
      nextActions: [{ label: 'Submit', onClick: vi.fn() }],
      sections: [{ name: 'notes', action: { label: 'Add note', run() {} } }],
      tabs: ref([
        { name: 'activity', value: 'activity', label: 'Activity' },
        {
          name: 'events',
          value: 'events',
          label: 'Events',
          action: { label: 'Schedule event', run() {} },
        },
      ]),
    })
    const order = titles(genericRecordCommands(ctx)).filter((title) =>
      [
        'Change status',
        'Submit',
        'Save',
        'Send email',
        'Share',
        'Add note',
        'Schedule event',
        'Go to tab',
        'Delete',
      ].includes(title),
    )
    expect(order).toEqual([
      'Change status',
      'Submit',
      'Save',
      'Send email',
      'Share',
      'Add note',
      'Schedule event',
      'Go to tab',
      'Delete',
    ])
  })

  it('shows a workflow action that waits for a save greyed, with why', () => {
    const nextActions = [
      {
        label: 'Approve',
        disabled: true,
        reason: 'Save your changes first',
        onClick: vi.fn(),
      },
    ]
    const approve = find(
      genericRecordCommands(context({ nextActions })),
      'Approve',
    )
    expect(approve).toMatchObject({
      disabled: true,
      subtitle: 'Save your changes first',
    })
  })

  it('shows a row once when a tab action repeats a quick action', () => {
    const tabs = ref([
      {
        name: 'emails',
        value: 'emails',
        label: 'Emails',
        action: { key: 'email', label: 'New email' },
      },
    ])
    const commands = genericRecordCommands(context({ tabs }))
    expect(titles(commands).filter((t) => t === 'Send email')).toHaveLength(1)
  })

  it("names a quick action by its label, not the phone bar's short one", () => {
    const run = vi.fn()
    const tabs = ref([
      {
        name: 'Events',
        value: 'Events',
        label: 'Events',
        action: { label: 'Schedule event', run() {} },
      },
    ])
    const quickActions = [
      { key: 'schedule', label: 'Schedule event', shortLabel: 'Schedule' },
    ]
    const commands = genericRecordCommands(
      context({ tabs, quickActions, runQuickAction: run }),
    )
    expect(titles(commands).filter((t) => /^Schedule/.test(t))).toEqual([
      'Schedule event',
    ])
    find(commands, 'Schedule event').perform()
    expect(run).toHaveBeenCalledWith('schedule')
  })

  it('changes the image, and removes one there is', () => {
    const image = { hasImage: true, change: vi.fn(), remove: vi.fn() }
    const commands = genericRecordCommands(context({ image }))
    find(commands, 'Change image').perform()
    find(commands, 'Remove image').perform()
    expect(image.change).toHaveBeenCalled()
    expect(image.remove).toHaveBeenCalled()
    const none = genericRecordCommands(
      context({ image: { ...image, hasImage: false } }),
    )
    expect(titles(none)).toContain('Upload image')
    expect(titles(none)).not.toContain('Remove image')
  })

  it('logs a call and inserts an email template where the page allows', () => {
    const logCall = vi.fn()
    const insertEmailTemplate = vi.fn()
    const commands = genericRecordCommands(
      context({ logCall, insertEmailTemplate }),
    )
    find(commands, 'Log a call').perform()
    find(commands, 'Insert email template').perform()
    expect(logCall).toHaveBeenCalled()
    expect(insertEmailTemplate).toHaveBeenCalled()
    expect(titles(genericRecordCommands(context()))).not.toContain('Log a call')
  })
})

describe("a script's commands", () => {
  it("adds a header component's commands with the script context", () => {
    const enrich = vi.fn()
    const commands = vi.fn(() => [
      { label: 'Enrich from website', icon: 'lucide-zap', run: enrich },
      { label: 'Undo enrichment', disabled: true, note: 'Nothing to undo' },
    ])
    const ctx = context({
      headerComponents: [{ name: 'enrich', component: {}, commands }],
    })
    const rows = genericRecordCommands(ctx)
    expect(commands).toHaveBeenCalledWith(ctx.scriptContext)
    find(rows, 'Enrich from website').perform()
    expect(enrich).toHaveBeenCalled()
    expect(find(rows, 'Undo enrichment')).toMatchObject({
      disabled: true,
      subtitle: 'Nothing to undo',
      group: 'Vendor',
    })
  })

  it("adds a panel section's commands, with a second step, then its action", async () => {
    const setPrimary = vi.fn()
    const sections = [
      {
        name: 'contacts',
        action: { label: 'Add contact', icon: 'lucide-user-plus', run() {} },
        commands: () => [
          {
            label: 'Set primary contact',
            items: async () => [
              { label: 'Asha', checked: true, note: 'Primary' },
              { label: 'Ravi', run: setPrimary },
            ],
          },
        ],
      },
    ]
    const rows = genericRecordCommands(context({ sections }))
    const titlesOf = titles(rows)
    expect(titlesOf.indexOf('Set primary contact')).toBeLessThan(
      titlesOf.indexOf('Add contact'),
    )
    const children = await find(rows, 'Set primary contact').children()
    expect(children[0]).toMatchObject({
      title: 'Asha',
      checked: true,
      subtitle: 'Primary',
    })
    children[1].perform()
    expect(setPrimary).toHaveBeenCalled()
  })

  it('leaves out the commands of a script that throws, and keeps the rest', () => {
    const error = vi.spyOn(console, 'error').mockImplementation(() => {})
    const sections = [
      {
        name: 'broken',
        commands: () => {
          throw new Error('no')
        },
      },
    ]
    const rows = genericRecordCommands(context({ sections }))
    expect(titles(rows)).toContain('Go to tab')
    expect(error).toHaveBeenCalled()
    error.mockRestore()
  })
})

describe("a linkedList's commands", () => {
  const linkedList = {
    doctype: 'Contact',
    fieldname: 'vendor',
    label: 'Contact',
  }
  const list = (permissions, records = []) => ({
    resource: { data: { permissions, records }, reload: vi.fn() },
  })

  it("offers a tab's New and Add existing as its + does", () => {
    const tabs = ref([
      {
        name: 'contacts',
        value: 'contacts',
        label: 'Contacts',
        linkedList: { ...linkedList, addExisting: true },
      },
    ])
    const shown = list({ create: 1, write: 1 })
    const rows = genericRecordCommands(
      context({ tabs, getLinkedList: () => shown }),
    )
    find(rows, 'New Contact').perform()
    expect(linkedListActions.createLinkedRecord).toHaveBeenCalledWith(
      'Contact',
      shown,
    )
    find(rows, 'Add existing Contact').perform()
    expect(linkedListActions.showLinkExisting).toHaveBeenCalledWith(
      expect.objectContaining({ doctype: 'Contact', value: 'V-001' }),
    )
    const readOnly = genericRecordCommands(
      context({ tabs, getLinkedList: () => list({}) }),
    )
    expect(titles(readOnly)).not.toContain('New Contact')
  })

  it("removes a panel section's linked contact in a second step", async () => {
    const shown = list({ write: 1 }, [{ name: 'C-1', full_name: 'Asha' }])
    const sections = [{ name: 'contacts', linkedList }]
    const rows = genericRecordCommands(
      context({ sections, getLinkedList: () => shown }),
    )
    const [asha] = await find(rows, 'Remove from vendor').children()
    asha.perform()
    expect(linkedListActions.unlinkRecord).toHaveBeenCalledWith(
      shown,
      linkedList,
      'C-1',
    )
  })
})

describe('tab actions', () => {
  it("runs a script tab's action and its menuItem on the open tab", async () => {
    const run = vi.fn()
    const action = {
      label: 'Send template',
      run,
      menuItem: { label: 'WhatsApp message', run: vi.fn() },
    }
    const tabs = ref([
      { name: 'whatsapp', value: 'whatsapp', label: 'WhatsApp', action },
    ])
    const ctx = context({ tabs })
    const rows = genericRecordCommands(ctx)
    expect(find(rows, 'Send template').subtitle).toBe('WhatsApp')
    expect(titles(rows)).toContain('WhatsApp message')
    await find(rows, 'Send template').perform()
    expect(ctx.changeTabTo).toHaveBeenCalledWith('whatsapp')
    expect(ctx.runTabAction).toHaveBeenCalledWith(action)
  })

  it("lists an action's items as a second step, and nothing for Activity's New", async () => {
    const tabs = ref([
      {
        name: 'activity',
        value: 'activity',
        label: 'Activity',
        action: { label: 'New', items: [{ label: 'Email', key: 'email' }] },
      },
      {
        name: 'files',
        value: 'files',
        label: 'Files',
        action: { label: 'Add file', items: [{ label: 'Upload', run() {} }] },
      },
    ])
    const rows = genericRecordCommands(context({ tabs }))
    expect(titles(rows)).not.toContain('New')
    expect(titles(await find(rows, 'Add file').children())).toEqual(['Upload'])
  })
})

describe("a panel section's action", () => {
  it('gives way to a command of the same title', () => {
    const own = vi.fn()
    const sections = [
      {
        name: 'contacts',
        action: { label: 'Add contact', run: vi.fn() },
        commands: () => [{ label: 'Add contact', items: [], run: own }],
      },
    ]
    const rows = genericRecordCommands(context({ sections }))
    const added = rows.filter((row) => row.title === 'Add contact')
    expect(added).toHaveLength(1)
    expect(added[0].children).toBeTypeOf('function')
  })
})

describe("a script command's row", () => {
  it('stays whatever is typed when alwaysShown, and runs with the typed text', async () => {
    const { commandPaletteQuery } = await import(
      '@/composables/useCommandPalette'
    )
    const create = vi.fn()
    const sections = [
      {
        name: 'contacts',
        commands: () => [
          {
            label: 'Add contact',
            items: [
              { label: 'Create new contact', alwaysShown: true, run: create },
            ],
          },
        ],
      },
    ]
    const rows = genericRecordCommands(context({ sections }))
    const [row] = await find(rows, 'Add contact').children()
    expect(row.rank).toBe(0)
    commandPaletteQuery.value = ' Lata '
    row.perform()
    expect(create).toHaveBeenCalledWith('Lata')
    commandPaletteQuery.value = ''
  })

  it('shows Save with its keys only where Mod+S saves', () => {
    const save = vi.fn()
    const row = (overrides) =>
      find(genericRecordCommands(context({ save, ...overrides })), 'Save')
    expect(row({ saveShortcut: true }).shortcut).toEqual(SHORTCUTS.save)
    expect(row({ saveShortcut: false }).shortcut).toBeUndefined()
  })
})

describe('record rows with their keys', () => {
  const on = (isOn) => ({ isOn: () => isOn, run: vi.fn() })
  const keys = {
    status: on(true),
    assign: on(false),
    assignToMe: on(false),
    remove: on(true),
    back: on(true),
  }
  const quickActions = [
    { key: 'comment', label: 'Comment', shortcut: SHORTCUTS.comment },
  ]
  const menuActions = [
    { label: 'Delete', shortcut: SHORTCUTS.deleteRecord, onClick: vi.fn() },
  ]

  it('shows the keys that work now', () => {
    const commands = genericRecordCommands(
      context({ keys, quickActions, menuActions }),
    )
    expect(find(commands, 'Change status').shortcut).toBe(SHORTCUTS.status)
    expect(find(commands, 'Add comment').shortcut).toBe(SHORTCUTS.comment)
    expect(find(commands, 'Delete').shortcut).toBe(SHORTCUTS.deleteRecord)
  })

  it('shows none where the keys are off (a phone, the Arrange page)', () => {
    const commands = genericRecordCommands(
      context({ keys: null, quickActions, menuActions }),
    )
    expect(commands.filter((command) => command.shortcut)).toEqual([])
  })
})
