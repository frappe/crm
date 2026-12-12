// Another app's palette commands: a `palette` key on a command in its crm_pages/commands.js
import { getShortcutKeys, matchesShortcut } from '@/utils/shortcuts'

const startCall = vi.fn()

function command(palette, run = () => {}) {
  return { args: '()', doc: '', palette, run }
}

// CRM's own commands.js opens settings; its palette has none of them
vi.mock('@/composables/settings', () => ({ openSettings: vi.fn() }))
vi.mock('virtual:app-pages', () => ({
  views: {},
  default: {
    telephony: {
      'commands.js': async () => ({
        default: {
          makeCall: {
            args: '({number})',
            doc: 'Start a call in the call bar.',
            run: (page, args) => startCall(page, args),
          },
          openDialer: {
            args: '({number?})',
            doc: 'Open the dialer.',
            palette: {
              title: 'Open dialer',
              group: 'Telephony',
              icon: 'phone',
              keywords: 'call dial',
              shortcut: { key: 'j', mod: true, shift: true },
              args: { number: '' },
            },
            run: (page, args) => startCall(page, args),
          },
        },
      }),
    },
    whatsapp: {
      'commands.js': async () => {
        throw new Error('broken file')
      },
    },
  },
}))

window.page_apps = { apps: ['crm', 'telephony', 'whatsapp'], owners: {} }

const { loadCommands } = await import('@/pageFiles/apps')
const { MAX_APP_COMMANDS, getAppPaletteCommands } = await import(
  '@/components/CommandPalette/appCommands'
)

describe("another app's palette commands", () => {
  it('come from its commands.js, with their group, icon and keys', async () => {
    const commands = await loadCommands({ report: () => {} })
    const rows = getAppPaletteCommands(commands, { report: vi.fn() })
    expect(rows.map((row) => row.id)).toEqual(['app-telephony-openDialer'])
    const [row] = rows
    expect(row).toMatchObject({
      title: 'Open dialer',
      group: 'Telephony',
      icon: 'phone',
      keywords: 'call dial',
    })
    expect(getShortcutKeys(row.shortcut, false)).toEqual(['Ctrl', 'Shift', 'J'])
    await row.perform()
    expect(startCall).toHaveBeenCalledWith(null, { number: '' })
  })

  it('run from their shortcut', async () => {
    const rows = getAppPaletteCommands(await loadCommands({ report: () => {} }))
    const event = (overrides) => ({
      key: 'J',
      ctrlKey: true,
      shiftKey: true,
      altKey: false,
      metaKey: false,
      defaultPrevented: false,
      ...overrides,
    })
    const [row] = rows
    expect(row.id).toBe('app-telephony-openDialer')
    expect(matchesShortcut(event(), row.shortcut)).toBe(true)
    expect(matchesShortcut(event({ shiftKey: false }), row.shortcut)).toBe(
      false,
    )
  })

  it('default to the Commands group and a plain icon', () => {
    const [row] = getAppPaletteCommands({
      sales: { sync: command({ title: 'Sync now' }) },
    })
    expect(row).toMatchObject({ group: 'Commands', icon: 'zap' })
    expect(row.shortcut).toBeUndefined()
  })

  it('leave a wrong one out and report it; the others stay', () => {
    const report = vi.fn()
    const rows = getAppPaletteCommands(
      {
        sales: {
          noTitle: command({ group: 'Sales' }),
          longTitle: command({ title: 'x'.repeat(81) }),
          htmlIcon: command({ title: 'Icon', icon: '<svg onload=x>' }),
          noRun: { args: '()', doc: '', palette: { title: 'No run' } },
          oneKey: command({ title: 'One key', shortcut: { key: 'n' } }),
          copyKey: command({
            title: 'Copy',
            shortcut: { key: 'c', mod: true },
          }),
          crmKey: command({
            title: 'Steals search',
            shortcut: { key: 'k', mod: true },
          }),
          extraKey: command({
            title: 'Extra',
            shortcut: { key: 'j', mod: true, shift: true, meta: true },
          }),
          good: command({ title: 'Good' }),
        },
      },
      { report },
    )
    expect(rows.map((row) => row.title)).toEqual(['Good'])
    expect(report).toHaveBeenCalledTimes(8)
    expect(report.mock.calls[0][0]).toBe(
      'CRM: sales.noTitle is left out of the palette: palette.title must be text of 1 to 80 characters',
    )
  })

  it('keep their title as text, never HTML', () => {
    const [row] = getAppPaletteCommands({
      sales: { odd: command({ title: '<img src=x onerror=alert(1)>' }) },
    })
    expect(row.title).toBe('<img src=x onerror=alert(1)>')
    expect(row.translate).toBeUndefined()
  })

  it('give a second app no shortcut the first one took', () => {
    const shortcut = { key: 'j', mod: true, shift: true }
    const report = vi.fn()
    const rows = getAppPaletteCommands(
      {
        one: { a: command({ title: 'A', shortcut }) },
        two: { b: command({ title: 'B', shortcut }) },
      },
      { report },
    )
    expect(rows.map((row) => row.title)).toEqual(['A'])
    expect(report.mock.calls[0][0]).toContain('two.b')
  })

  it(`take at most ${MAX_APP_COMMANDS} from one app`, () => {
    const report = vi.fn()
    const declared = Object.fromEntries(
      Array.from({ length: MAX_APP_COMMANDS + 3 }, (_, index) => [
        `c${index}`,
        command({ title: `Command ${index}` }),
      ]),
    )
    const rows = getAppPaletteCommands(
      { sales: declared, other: { one: command({ title: 'One' }) } },
      { report },
    )
    expect(rows).toHaveLength(MAX_APP_COMMANDS + 1)
    expect(report).toHaveBeenCalledOnce()
  })

  it('are none for nothing loaded', () => {
    expect(getAppPaletteCommands({})).toEqual([])
    expect(getAppPaletteCommands(null)).toEqual([])
  })
})
