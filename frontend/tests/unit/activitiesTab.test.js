import { describe, expect, it } from 'vitest'
import { Tabs } from 'frappe-ui'
import { createApp, defineComponent, h, nextTick, ref } from 'vue'
import { showActivitiesTab } from '@/utils/activitiesTab'

// a stand-in for Activities: one per tab panel, with a composer that opens
const Panel = defineComponent({
  props: { tab: { type: String, default: '' } },
  setup(props, { expose }) {
    const isOpen = ref(false)
    expose({ open: () => (isOpen.value = true) })
    return () =>
      h('div', { 'data-panel': props.tab, 'data-open': isOpen.value })
  },
})

// a record page: frappe-ui Tabs mounting a Panel in each tab's panel, as Lead and Deal do
function mountPage(firstTab) {
  const activeTab = ref(firstTab)
  const activities = ref(null)
  const Page = defineComponent({
    setup: () => () =>
      h(
        Tabs,
        {
          modelValue: activeTab.value,
          'onUpdate:modelValue': (tab) => (activeTab.value = tab),
          tabs: [
            { label: 'Activity', value: 'activity' },
            { label: 'Emails', value: 'emails' },
            { label: 'Notes', value: 'notes' },
          ],
        },
        {
          'tab-panel': ({ tab }) =>
            h(Panel, { tab: tab.value, ref: (el) => (activities.value = el) }),
        },
      ),
  })
  const root = document.createElement('div')
  document.body.append(root)
  const app = createApp(Page)
  app.mount(root)
  return { root, app, activeTab, activities }
}

async function settle() {
  for (let i = 0; i < 5; i++) await nextTick()
  await new Promise((resolve) => setTimeout(resolve, 50))
}

describe('showActivitiesTab', () => {
  it("opens the composer in the new tab's panel, not the one on its way out", async () => {
    const page = mountPage('notes')
    await settle()

    const shown = await showActivitiesTab(
      () => page.activities.value,
      page.activeTab,
      'emails',
    )
    shown.open()
    await settle()

    const panels = page.root.querySelectorAll('[data-panel]')
    expect(panels).toHaveLength(1)
    expect(panels[0].dataset.panel).toBe('emails')
    expect(panels[0].dataset.open).toBe('true')
    page.app.unmount()
  })

  it('returns the shown panel when the tab is already open', async () => {
    const page = mountPage('emails')
    await settle()
    const before = page.activities.value

    expect(
      await showActivitiesTab(
        () => page.activities.value,
        page.activeTab,
        'emails',
      ),
    ).toBe(before)
    page.app.unmount()
  })
})
