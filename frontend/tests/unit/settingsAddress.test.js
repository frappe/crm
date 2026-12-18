import { createApp, defineComponent, h, nextTick } from 'vue'

const state = vi.hoisted(() => ({ manager: true, whatsapp: false }))
const { isPhone } = vi.hoisted(() => ({ isPhone: { value: false } }))

vi.mock('@/stores/session', () => ({
  sessionStore: () => ({ isLoggedIn: true, user: 'sales@example.com' }),
}))
vi.mock('@/stores/users', () => ({
  usersStore: () => ({
    users: { fetched: true, promise: Promise.resolve() },
    isCrmUser: () => true,
    isManager: () => state.manager,
    getUser: () => ({ full_name: 'Sales User', name: 'sales@example.com' }),
  }),
}))
vi.mock('@/stores/views', () => ({
  viewsStore: () => ({
    views: { promise: Promise.resolve(), data: [] },
    standardViews: { value: {} },
    getDefaultView: () => null,
    getDoctypeDefaultView: () => null,
  }),
}))
vi.mock('@/composables/phone', async (importOriginal) => {
  const { ref } = await import('vue')
  isPhone.ref = ref(false)
  return { ...(await importOriginal()), isPhone: isPhone.ref }
})
// a few pages in the real order, so the dialog runs without every settings page
vi.mock('@/components/Settings/settingsTabs', async () => {
  const { computed } = await import('vue')
  const lookups = await import('@/components/Settings/settingsPages')
  const manager = () => state.manager
  const item = (key, label, condition) => ({ key, label, condition })
  return {
    useSettingsTabs() {
      const allTabs = computed(() => [
        { items: [item('profile', 'Profile'), item('general', 'General')] },
        {
          items: [
            item('users', 'Users', manager),
            item('email-templates', 'Templates'),
            item('booking-pages', 'Booking Pages'),
            item('whatsapp', 'WhatsApp', () => state.whatsapp),
          ],
        },
      ])
      const allPages = computed(() => allTabs.value.flatMap((t) => t.items))
      const pages = computed(() =>
        allPages.value.filter((p) => !p.condition || p.condition()),
      )
      const tabs = computed(() =>
        allTabs.value.map((tab) => ({
          ...tab,
          items: tab.items.filter((p) => pages.value.includes(p)),
        })),
      )
      return {
        allTabs,
        tabs,
        pages,
        findPage: (page) => lookups.findSettingsPage(allPages.value, page),
        getVisiblePage: (key) =>
          lookups.getVisibleSettingsPage(allPages.value, pages.value, key),
      }
    },
  }
})
vi.mock('@/components/Settings/SettingsPhone.vue', () => ({
  default: { render: () => null },
}))
vi.mock('@/utils/dialogs', () => ({
  createDialog: vi.fn(),
  isDialogOpen: () => false,
  Dialogs: {},
}))
const page = { default: { render: () => null } }
vi.mock('@/pages/GenericRecord.vue', () => page)
vi.mock('@/pages/GenericList.vue', () => page)
vi.mock('@/pages/Setup.vue', () => page)

const { default: router } = await import('@/router')
const settings = await import('@/composables/settings')
const { useSettingsTabs } = await import('@/components/Settings/settingsTabs')
const { readFileSync } = await import('node:fs')
const { default: Settings } = await import('@/components/Settings/Settings.vue')
const { parseSettingsHash } = await import('@/utils/settingsHash')

// each test starts on its own list URL, so no entry from an earlier test matches
let list = ''
const path = () => router.currentRoute.value.fullPath.replace(list, 'LIST')
// Back resolves when the router has handled the popstate
const goBack = () =>
  new Promise((resolve) => {
    const stop = router.afterEach(() => (stop(), resolve()))
    router.back()
  })
const settle = async () => {
  await router.isReady()
  await nextTick()
  await new Promise((resolve) => setTimeout(resolve, 0))
  await nextTick()
}

beforeEach(async () => {
  state.manager = true
  state.whatsapp = false
  isPhone.ref.value = false
  window.doctype_slugs = { 'site-visit': 'Site Visit' }
  list = `/leads/view/list?test=${Math.random().toString(36).slice(2)}`
  await router.push(list)
})

describe('settings hash', () => {
  it('reads a page key, a bare address and other hashes', () => {
    expect(parseSettingsHash('#settings/booking-pages')).toBe('booking-pages')
    expect(parseSettingsHash('#settings')).toBe('')
    expect(parseSettingsHash('#emails')).toBe(null)
    expect(parseSettingsHash('#settingsx')).toBe(null)
    expect(parseSettingsHash('')).toBe(null)
  })
})

describe('opening Settings by address', () => {
  it('opens over a built-in route and Back closes it', async () => {
    await settings.openSettings('booking-pages')
    expect(path()).toBe('LIST#settings/booking-pages')
    expect(settings.showSettings.value).toBe(true)
    expect(settings.activeSettingsPage.value).toBe('booking-pages')

    await goBack()
    expect(path()).toBe('LIST')
    expect(settings.showSettings.value).toBe(false)
  })

  it('survives the redirect of a generic route', async () => {
    await router.push('/site-visit#settings/brand')
    expect(path()).toBe('/site-visit/view/list#settings/brand')
    expect(settings.activeSettingsPage.value).toBe('brand')
  })

  it('closes onto the page under it without a second Back', async () => {
    await settings.openSettings('profile')
    await settings.openSettings('brand')
    expect(path()).toBe('LIST#settings/brand')
    await settings.closeSettings()
    await settle()
    expect(path()).toBe('LIST')
    expect(history.state.forward).toContain('#settings/')
  })

  it('closes a loaded address in place', async () => {
    await router.replace(list + '#settings/brand')
    await settings.closeSettings()
    expect(path()).toBe('LIST')
  })

  it('restores a record tab when it closes', async () => {
    await router.push('/leads/CRM-LEAD-1#emails')
    await settings.openSettings('profile')
    expect(path()).toBe('/leads/CRM-LEAD-1#settings/profile')
    await settings.closeSettings()
    await settle()
    expect(path()).toBe('/leads/CRM-LEAD-1#emails')
  })
})

describe('back from an email provider sign-in', () => {
  afterEach(() => {
    window.crm_setup_pending = false
  })

  it('opens Email Accounts and keeps the result for its panel', async () => {
    await router.replace(list + '&email_oauth=connected')
    await settings.openEmailAccountsAfterSignIn()
    expect(path()).toBe('LIST&email_oauth=connected#settings/email-accounts')
  })

  it('leaves Settings closed without a sign-in result', async () => {
    await settings.openEmailAccountsAfterSignIn()
    expect(path()).toBe('LIST')
    expect(settings.showSettings.value).toBe(false)
  })

  it('leaves the result to Setup, which reads it in its email step', async () => {
    window.crm_setup_pending = true
    await router.replace('/setup?email_oauth=connected')
    await settings.openEmailAccountsAfterSignIn()
    expect(router.currentRoute.value.fullPath).toBe(
      '/setup?email_oauth=connected',
    )
    expect(settings.showSettings.value).toBe(false)
  })
})

describe('Settings pages on a phone', () => {
  beforeEach(() => (isPhone.ref.value = true))

  it('stacks a page on the list, so Back returns to the list', async () => {
    await settings.openSettings()
    expect(path()).toBe('LIST#settings')
    await settings.openSettings('brand')
    expect(path()).toBe('LIST#settings/brand')

    await goBack()
    expect(path()).toBe('LIST#settings')
    await goBack()
    expect(path()).toBe('LIST')
  })

  it('opens a page from outside Settings over the list', async () => {
    await settings.openSettings('profile')
    expect(path()).toBe('LIST#settings/profile')
    await goBack()
    expect(path()).toBe('LIST#settings')
    await goBack()
    expect(path()).toBe('LIST')
  })

  it('header Back goes back to the list it came from', async () => {
    await settings.openSettings()
    await settings.openSettings('brand')
    await settings.showSettingsList()
    await settle()
    expect(path()).toBe('LIST#settings')
    expect(history.state.forward).toContain('#settings/brand')
  })

  it('closes from a page over the list onto the page under Settings', async () => {
    await settings.openSettings()
    await settings.openSettings('brand')
    await settings.closeSettings()
    await settle()
    expect(path()).toBe('LIST')
    // the entry below is not the Settings list, so Back does not reopen it
    expect(history.state.back ?? '').not.toContain(list)
    expect(settings.showSettings.value).toBe(false)
  })

  it('drops phone layer ids when it closes in place', async () => {
    await router.replace(list + '#settings/brand')
    history.replaceState({ ...history.state, backClose: ['sheet'] }, '')
    await settings.closeSettings()
    expect(path()).toBe('LIST')
    expect(history.state.backClose).toBe(null)
  })

  it('header Back on a loaded page address shows the list in place', async () => {
    await router.replace(list + '#settings/brand')
    await settings.showSettingsList()
    expect(path()).toBe('LIST#settings')
  })
})

describe('settings pages', () => {
  const tabs = () => useSettingsTabs()

  it('gives every page a unique kebab-case key', () => {
    const source = readFileSync(
      'src/components/Settings/settingsTabs.js',
      'utf8',
    )
    const keys = [...source.matchAll(/^ {12}key: '(.*)',$/gm)].map((m) => m[1])
    expect(keys).toHaveLength(24)
    expect(new Set(keys).size).toBe(24)
    keys.forEach((key) => expect(key).toMatch(/^[a-z]+(-[a-z]+)*$/))
  })

  it('finds a page by key, English label or translated label', () => {
    const { findPage } = tabs()
    expect(findPage('email-templates').key).toBe('email-templates')
    expect(findPage('Templates').key).toBe('email-templates')
    expect(findPage('nope')).toBe(undefined)
    expect(findPage('')).toBe(null)
  })

  it('opens the next visible page for a hidden key', () => {
    state.manager = false
    const { getVisiblePage, pages } = tabs()
    expect(getVisiblePage('users').key).toBe('email-templates')
    expect(getVisiblePage('whatsapp')).toBe(null)
    expect(getVisiblePage('nope')).toBe(null)
    expect(pages.value[0].key).toBe('profile')
  })
})

describe('Settings dialog', () => {
  let app
  const mountSettings = async () => {
    app = createApp(defineComponent({ render: () => h(Settings) }))
    app.config.globalProperties.__ = globalThis.__
    app.use(router)
    app.mount(document.createElement('div'))
    await settle()
  }
  afterEach(() => app?.unmount())

  it('names the first page for a bare address on a computer', async () => {
    await router.push(list + '#settings')
    await mountSettings()
    expect(path()).toBe('LIST#settings/profile')
  })

  it('lists the visible pages by key and moves between them', async () => {
    await router.push(list + '#settings/booking-pages')
    await mountSettings()
    const rows = [...document.body.querySelectorAll('nav [data-page]')]
    expect(rows.map((row) => row.dataset.page)).toEqual([
      'profile',
      'general',
      'users',
      'email-templates',
      'booking-pages',
    ])
    await settings.openSettings('users')
    await settle()
    expect(path()).toBe('LIST#settings/users')
  })

  it('stays open on Back while a builder has unsaved work', async () => {
    await mountSettings()
    await settings.openSettings('brand')
    settings.disableSettingModalOutsideClick.value = true
    router.back()
    await new Promise((resolve) => setTimeout(resolve, 50))
    await settle()
    expect(path()).toBe('LIST#settings/brand')
    settings.disableSettingModalOutsideClick.value = false
    await goBack()
    expect(path()).toBe('LIST')
  })

  it('keeps a bare address on a phone, where it is the list', async () => {
    isPhone.ref.value = true
    await router.push(list + '#settings')
    await mountSettings()
    expect(path()).toBe('LIST#settings')
  })

  it('turns a page label from an older caller into its key', async () => {
    await mountSettings()
    await settings.openSettings('Booking Pages')
    await settle()
    expect(path()).toBe('LIST#settings/booking-pages')
  })

  it('keeps a hidden or unknown key in the address', async () => {
    await mountSettings()
    await settings.openSettings('whatsapp')
    await settle()
    expect(path()).toBe('LIST#settings/whatsapp')
    await settings.openSettings('nope')
    await settle()
    expect(path()).toBe('LIST#settings/nope')
  })
})
