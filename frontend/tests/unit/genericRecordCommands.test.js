import { genericRecordCommands } from '@/components/CommandPalette/genericRecordCommands'
import { ref } from 'vue'

function context(overrides = {}) {
  return {
    group: 'Vendor',
    doctype: 'Vendor',
    docname: 'V-001',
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
    tabs: ref([{ name: 'activity', value: 'activity', label: 'Activity' }]),
    changeTabTo: vi.fn(),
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
    headerButtons: [],
    menuActions: [
      { label: 'Copy record URL', icon: 'lucide-link', onClick: vi.fn() },
      { label: 'Edit layout', submenu: [{ label: 'Details' }] },
      { label: 'Delete', icon: 'lucide-trash-2', onClick: vi.fn() },
    ],
    ...overrides,
  }
}

const titles = (commands) => commands.map((command) => command.title)

describe('genericRecordCommands', () => {
  it('changes the status from a drill-in and from flat rows', async () => {
    const ctx = context()
    const commands = genericRecordCommands(ctx)
    const change = commands.find((c) => c.title === 'Change status')
    const children = await change.children()
    expect(titles(children)).toEqual(['Active', 'Blocked'])
    expect(children.map((c) => c.checked)).toEqual([true, false])
    expect(children.every((c) => typeof c.icon === 'function')).toBe(true)

    const flat = commands.find((c) => c.title === 'Set status: Blocked')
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
    commands.find((c) => c.title === 'Call').perform()
    expect(ctx.runQuickAction).toHaveBeenCalledWith('call')
  })

  it("adds the … menu's items, not its submenus", () => {
    const titlesOf = titles(genericRecordCommands(context()))
    expect(titlesOf).toContain('Copy record URL')
    expect(titlesOf).toContain('Delete')
    expect(titlesOf).not.toContain('Edit layout')
  })

  it("adds a script's header buttons whose condition holds, unless disabled", () => {
    const run = vi.fn()
    const headerButtons = [
      { label: 'Create quotation', onClick: run },
      { label: 'Hidden', onClick: vi.fn(), condition: () => false },
      { label: 'Convert', onClick: vi.fn(), primary: true, disabled: true },
      { group: 'More', items: [{ label: 'Archive', onClick: vi.fn() }] },
    ]
    const commands = genericRecordCommands(context({ headerButtons }))
    expect(titles(commands)).toContain('Create quotation')
    expect(titles(commands)).toContain('Archive')
    expect(titles(commands)).not.toContain('Hidden')
    expect(titles(commands)).not.toContain('Convert')
    commands.find((c) => c.title === 'Create quotation').perform()
    expect(run).toHaveBeenCalled()
  })

  it('goes to a tab', () => {
    const ctx = context()
    const commands = genericRecordCommands(ctx)
    commands.find((c) => c.title === 'Go to Activity').perform()
    expect(ctx.changeTabTo).toHaveBeenCalledWith('activity')
  })
})
