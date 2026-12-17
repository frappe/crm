// The tab a FieldLayout shows is the page's: held by name, it survives a remount, a reload
// of the layout with the same labels, and (as DataFields keeps it) a page remount.
import { describe, it, expect, vi } from 'vitest'
import { createApp, defineComponent, h, nextTick, ref } from 'vue'

vi.mock('@/stores/meta', () => ({ getMeta: () => ({ doctypesMeta: {} }) }))
vi.mock('@/stores/users', () => ({
  usersStore: () => ({
    users: { data: { crmUsers: [] } },
    getUser: () => ({}),
  }),
}))
vi.mock('@/composables/telephony', () => ({ callEnabled: { value: false } }))
vi.mock('@/utils/dialogs', () => ({ createDialog: vi.fn() }))
vi.mock('@/stores/global', () => ({
  globalStore: () => ({ $dialog: vi.fn(), $socket: null, makeCall: vi.fn() }),
}))
vi.mock('@/router', () => ({
  default: {
    push() {},
    currentRoute: { value: {} },
    beforeEach() {},
    afterEach() {},
    onError() {},
  },
}))
vi.mock('vue-router', async (original) => ({
  ...(await original()),
  useRouter: () => ({ resolve: () => ({ href: '' }), push() {} }),
}))

const { default: FieldLayout } = await import(
  '@/components/FieldLayout/FieldLayout.vue'
)

// two tabs labelled alike, each with one section of one field
function tabsLabelled(label, suffix = '') {
  return ['a', 'b'].map((key, index) => ({
    name: `tab_${key}`,
    label,
    sections: [
      {
        name: `section_${key}${suffix}`,
        label: ['First', 'Second'][index],
        columns: [
          {
            name: `c_${key}`,
            fields: [
              {
                fieldname: `f_${key}`,
                fieldtype: 'Data',
                label: `Field ${key}`,
              },
            ],
          },
        ],
      },
    ],
  }))
}

// a form of `tabs` whose tab name the parent holds; `show` and `tabs` let a test remount or reload it
function mountLayout({ tabs, tabName = ref('') }) {
  const show = ref(true)
  const root = document.createElement('div')
  document.body.appendChild(root)
  const app = createApp(
    defineComponent({
      setup: () => () =>
        show.value &&
        h(FieldLayout, {
          tabs: tabs.value,
          data: {},
          doctype: 'CRM Deal',
          context: { fieldPropertyOverrides: {} },
          tabName: tabName.value,
          'onUpdate:tabName': (value) => (tabName.value = value),
        }),
    }),
  )
  app.config.globalProperties.__ = globalThis.__
  app.mount(root)
  return { root, app, show, tabName }
}

async function settle() {
  for (let i = 0; i < 4; i++) await nextTick()
  await new Promise((resolve) => setTimeout(resolve))
}

const selected = (root) =>
  root.querySelector(
    '[role="tab"][aria-selected="true"], [role="tab"][data-state="active"]',
  )
const shownSection = (root) =>
  root.querySelector('[role="tabpanel"]:not([hidden]) .section').textContent

function pick(root, index) {
  const tab = root.querySelectorAll('[role="tab"]')[index]
  tab.dispatchEvent(new MouseEvent('mousedown', { bubbles: true }))
  tab.click()
}

describe('FieldLayout tab state', () => {
  it('keeps the selected tab when the layout remounts', async () => {
    const tabs = ref(tabsLabelled('Details'))
    tabs.value[1].label = 'Data'
    const { root, app, show, tabName } = mountLayout({ tabs })
    await settle()
    pick(root, 1)
    await settle()
    expect(tabName.value).toBe('tab_b')

    show.value = false
    await settle()
    show.value = true
    await settle()
    expect(selected(root).textContent).toContain('Data')
    app.unmount()
    root.remove()
  })

  it('keeps the selected tab by name when labels are duplicated and the tabs reload', async () => {
    const tabs = ref(tabsLabelled('New Tab'))
    const { root, app } = mountLayout({ tabs })
    await settle()
    pick(root, 1)
    await settle()
    expect(shownSection(root)).toContain('Second')

    tabs.value = tabsLabelled('New Tab', '_new')
    await settle()
    expect(shownSection(root)).toContain('Second')
    app.unmount()
    root.remove()
  })

  it('starts on the tab name the page restored', async () => {
    const tabs = ref(tabsLabelled('New Tab'))
    const { root, app } = mountLayout({ tabs, tabName: ref('tab_b') })
    await settle()
    expect(shownSection(root)).toContain('Second')
    app.unmount()
    root.remove()
  })
})
