import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { SETTINGS_INDEX } from '@/components/Settings/settingsIndex'

const SETTINGS = resolve(import.meta.dirname, '../../src/components/Settings')

// the component that draws each indexed page's settings
const PAGE_SOURCES = {
  profile: 'Profile/ProfileSettings.vue',
  preferences: 'PreferencesSettings.vue',
  general: 'GeneralSettings.vue',
  dashboard: 'DashboardSettings.vue',
  defaults: 'DefaultsSettings.vue',
  brand: 'BrandSettings.vue',
  calendar: 'CalendarSettings.vue',
  enrichment: 'Enrichment/GeneralTab.vue',
  telephony: 'Telephony/TelephonySettings.vue',
}

const read = (file) => readFileSync(resolve(SETTINGS, file), 'utf8')
const isQuotedIn = (source, text) =>
  source.includes(`'${text}'`) || source.includes(`"${text}"`)

describe('settings index', () => {
  it('names only pages the Settings dialog has', () => {
    const tabs = read('settingsTabs.js')
    for (const page of Object.keys(SETTINGS_INDEX))
      expect(tabs, page).toContain(`key: '${page}'`)
  })

  it.each(Object.entries(SETTINGS_INDEX))(
    "%s: every label and description is still in the page's source",
    (page, settings) => {
      expect(PAGE_SOURCES[page], `no source for ${page}`).toBeTruthy()
      const source = read(PAGE_SOURCES[page])
      for (const { label, description } of settings) {
        expect(isQuotedIn(source, label), label).toBe(true)
        expect(isQuotedIn(source, description), description).toBe(true)
      }
    },
  )

  it('fails for a string the page does not hold', () => {
    expect(isQuotedIn(read('BrandSettings.vue'), 'Brand Colour')).toBe(false)
  })
})
