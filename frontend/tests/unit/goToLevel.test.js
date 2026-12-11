import { goToLevel } from '@/components/CommandPalette/paletteKeys'

vi.mock('@/stores/notifications', () => ({
  notificationsStore: () => ({ toggle: () => {} }),
  visible: { value: false },
}))
vi.mock('@/composables/settings', () => ({ openSettings: () => {} }))

describe('the Go to level', () => {
  it('lists the sidebar top to bottom, then Notifications and Settings', () => {
    const navigateRows = () => [
      { id: 'home', title: 'Home', goTo: 'H' },
      { id: 'leads', title: 'Leads', goTo: 'L' },
      { id: 'calendar', title: 'Calendar' },
    ]
    const rows = goToLevel(navigateRows).rows()
    expect(rows.map((row) => row.title)).toEqual([
      'Home',
      'Leads',
      'Calendar',
      'Notifications',
      'Settings',
    ])
    expect(rows.map((row) => row.letter)).toEqual(['h', 'l', 'c', 'i', 's'])
  })
})
