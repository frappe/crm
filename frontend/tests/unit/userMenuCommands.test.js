import { userMenuCommands } from '@/components/CommandPalette/userMenuCommands'
import { checkedFirst, groupCommands } from '@/utils/commandPalette'

function menu({ statuses = ['Active', 'Away'], current = 'Active' } = {}) {
  const calls = []
  const row = (label, extra = {}) => ({
    label,
    icon: `lucide-${label.toLowerCase()}`,
    onClick: () => calls.push(label),
    ...extra,
  })
  const rows = [
    row('My settings'),
    row('Theme', {
      keywords: 'appearance dark mode light mode',
      submenu: ['Light', 'Dark', 'System'].map((label) =>
        row(label, { selected: label === 'Dark' }),
      ),
    }),
    row(current, {
      name: 'Availability',
      condition: () => statuses.length > 0,
      submenu: statuses.map((status) =>
        row(status, { selected: status === current }),
      ),
    }),
    row('Log out', { theme: 'red', keywords: 'sign out' }),
  ]
  return { rows, calls }
}

const titles = (commands) => commands.map((command) => command.title)
const shown = (commands, query) =>
  groupCommands(commands, query).flatMap((group) => group.items)

describe('user menu rows in the palette', () => {
  it('lists every menu row under Account, by its own name', () => {
    const commands = userMenuCommands(menu().rows)
    expect(titles(shown(commands, ''))).toEqual([
      'My settings',
      'Theme',
      'Availability',
      'Log out',
    ])
    expect(new Set(commands.map((command) => command.group))).toEqual(
      new Set(['Account']),
    )
  })

  it('a row with a submenu drills down, its current option checked and first', async () => {
    const theme = userMenuCommands(menu().rows).find(
      (command) => command.title === 'Theme',
    )
    expect(theme.subtitle).toBe('Dark')
    const options = checkedFirst(await theme.children())
    expect(titles(options)).toEqual(['Dark', 'Light', 'System'])
    expect(options[0].checked).toBe(true)
  })

  it('each option is a row of its own while typing, so "dark" switches in one Enter', () => {
    const { rows, calls } = menu()
    const found = shown(userMenuCommands(rows), 'dark')
    expect(found[0]).toMatchObject({ title: 'Theme: Dark', checked: true })
    found[0].perform()
    expect(calls).toEqual(['Dark'])
    expect(titles(shown(userMenuCommands(rows), 'away'))).toEqual([
      'Availability: Away',
    ])
  })

  it('runs the menu row’s own handler', () => {
    const { rows, calls } = menu()
    const found = shown(userMenuCommands(rows), 'sign out')
    expect(titles(found)).toEqual(['Log out'])
    found[0].perform()
    expect(calls).toEqual(['Log out'])
  })

  it('leaves out a row whose condition fails', () => {
    const commands = userMenuCommands(menu({ statuses: [] }).rows)
    expect(titles(commands)).not.toContain('Availability')
  })

  it('picks up a row added to the menu later with no palette code', () => {
    const { rows, calls } = menu()
    rows.push({ label: 'Keyboard shortcuts', onClick: () => calls.push('k') })
    const found = shown(userMenuCommands(rows), 'keyboard')
    expect(titles(found)).toEqual(['Keyboard shortcuts'])
  })
})
