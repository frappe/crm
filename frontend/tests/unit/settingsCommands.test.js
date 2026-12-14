const openSettings = vi.fn()
vi.mock('@/composables/settings', () => ({ openSettings }))

const { getSettingsCommands, flatPageCommand, SETTINGS_PAGE_WEIGHT } =
  await import('@/components/CommandPalette/settingsCommands')
const { groupCommands, matchedAlias, scoreCommand } = await import(
  '@/utils/commandPalette'
)

const TABS = [
  {
    label: 'User Configuration',
    items: [{ key: 'preferences', label: 'Preferences', icon: 'sliders' }],
  },
  {
    label: 'System Configuration',
    items: [
      { key: 'brand', label: 'Brand', icon: 'sparkle' },
      { key: 'dashboard', label: 'Dashboard', icon: 'chart', phone: false },
    ],
  },
  {
    label: 'Integrations',
    items: [{ key: 'telephony', label: 'Telephony', icon: 'phone' }],
  },
]

function rows({ isManager = true, phone = false } = {}) {
  const { pages, settings } = getSettingsCommands(TABS, { isManager, phone })
  return [...pages.map(flatPageCommand), ...settings]
}

const titles = (commands) => commands.map((command) => command.title)
const ranked = (commands, query) =>
  groupCommands(commands, query).flatMap((group) => group.items)

describe('settings rows', () => {
  beforeEach(() => openSettings.mockClear())

  it('lists each page under its section, and each setting under Settings with its page', () => {
    const { pages, settings } = getSettingsCommands(TABS, {
      isManager: true,
      phone: false,
    })
    expect(pages.map((page) => [page.title, page.group])).toEqual([
      ['Preferences', 'User Configuration'],
      ['Brand', 'System Configuration'],
      ['Dashboard', 'System Configuration'],
      ['Telephony', 'Integrations'],
    ])
    const brandName = settings.find((row) => row.title === 'Brand Name')
    expect(brandName).toMatchObject({
      group: 'Settings',
      subtitle: 'Brand',
      icon: 'sparkle',
      hideWhenEmpty: true,
    })
  })

  it('shows settings only while typing', () => {
    expect(ranked(rows(), '')).toEqual([])
    expect(titles(ranked(rows(), 'favicon'))).toEqual(['Favicon'])
  })

  it('a page whose title holds the text stays above its settings', () => {
    expect(titles(ranked(rows(), 'brand')).slice(0, 3)).toEqual([
      'Brand',
      'Brand Name',
      'Brand Logo',
    ])
    expect(titles(ranked(rows(), 'dashboard'))[0]).toBe('Dashboard')
  })

  it('weighs a setting no more than a settings page', () => {
    for (const row of getSettingsCommands(TABS, { isManager: true }).settings)
      expect(row.weight).toBeLessThanOrEqual(SETTINGS_PAGE_WEIGHT)
  })

  it('finds a setting by its description and says why in the alias lane', () => {
    const theme = ranked(rows(), 'system theme')
    expect(titles(theme)).toEqual(['Theme'])
    expect(matchedAlias(theme[0], 'system theme')).toContain('or system theme')
  })

  it('shows a description as text, without its markup', () => {
    const tabs = [
      { label: 'S', items: [{ key: 'calendar', label: 'Calendar' }] },
    ]
    const { settings } = getSettingsCommands(tabs, { isManager: true })
    const row = settings.find((item) => item.title === 'Event Notifications')
    expect(row.aliases[0]).toBe(
      'Reminders will be sent before the event starts, based on the configured time',
    )
  })

  it('never lists a setting for scattered letters of a long description', () => {
    const row = rows().find((item) => item.title === 'Timezone')
    expect(scoreCommand(row, 'chap')).toBeLessThan(0)
    expect(
      scoreCommand({ ...row, substringOnly: false }, 'chap'),
    ).toBeGreaterThan(0)
  })

  it('leaves out manager-only settings for other users', () => {
    expect(titles(ranked(rows({ isManager: true }), 'twilio'))).toEqual([
      'Twilio',
    ])
    expect(ranked(rows({ isManager: false }), 'twilio')).toEqual([])
  })

  it('leaves out pages, and their settings, that a phone cannot open', () => {
    expect(titles(ranked(rows({ phone: true }), 'forecasting'))).toEqual([])
    expect(titles(ranked(rows({ phone: false }), 'forecasting'))).toEqual([
      'Enable Forecasting',
    ])
  })

  it('opens Settings at the page and names the setting to bring into view', () => {
    const row = rows().find((item) => item.title === 'Brand Logo')
    row.perform()
    expect(openSettings).toHaveBeenCalledWith('brand', {
      setting: {
        label: 'Brand Logo',
        description:
          'Appears in the left sidebar. Recommended size is 32x32 px in PNG or SVG',
      },
    })
    rows()
      .find((item) => item.title === 'Brand')
      .perform()
    expect(openSettings).toHaveBeenLastCalledWith('brand')
  })
})
