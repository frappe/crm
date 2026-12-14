import { createApp, h, nextTick, ref } from 'vue'

const { composerOpen, stub } = vi.hoisted(() => ({
  composerOpen: vi.fn(),
  stub: (name, expose = {}) => ({
    default: {
      name,
      props: ['open'],
      setup: (props, context) => {
        context.expose(expose)
        return () => null
      },
    },
  }),
}))
for (const path of [
  '@/components/DiscardSaveBar.vue',
  '@/components/PullToRefresh.vue',
  '@/components/GenericRecord/phone/GlanceRowsPhone.vue',
  '@/components/GenericRecord/phone/QuickActionsPhone.vue',
  '@/components/GenericRecord/phone/RecordCardPhone.vue',
  '@/components/GenericRecord/phone/RecordHeaderPhone.vue',
  '@/components/GenericRecord/phone/RecordPeoplePhone.vue',
  '@/components/GenericRecord/phone/RecordTabsPhone.vue',
  '@/components/GenericRecord/PrimaryAction.vue',
]) {
  vi.doMock(path, () => stub(path))
}
vi.mock('@/components/GenericRecord/phone/ComposerSheetPhone.vue', () =>
  stub('ComposerSheetPhone', { open: composerOpen }),
)
const detailsOpen = ref(null)
vi.mock('@/components/GenericRecord/phone/DetailsSheetPhone.vue', async () => {
  const { watchEffect } = await import('vue')
  return {
    default: {
      props: ['open'],
      setup(props) {
        watchEffect(() => (detailsOpen.value = props.open))
        return () => null
      },
    },
  }
})
const openActivityForm = vi.fn(() => false)
vi.mock('@/data/recordActivities', () => ({ openActivityForm }))
vi.mock('@/data/document', () => ({
  useDocument: () => ({
    document: { doc: { name: 'L-1' }, originalDoc: {}, save: {} },
  }),
}))

const { default: RecordPagePhone } = await import(
  '@/components/GenericRecord/phone/RecordPagePhone.vue'
)

function mount() {
  const page = ref(null)
  const app = createApp({
    render: () =>
      h(RecordPagePhone, {
        ref: page,
        doctype: 'CRM Lead',
        name: 'L-1',
        meta: {},
        title: 'Ada',
        tabs: [],
        canEmail: true,
        getScriptProps: () => ({}),
        timeline: { reload: vi.fn() },
        getTabActivities: () => [],
        onRefresh: vi.fn(),
      }),
  })
  app.config.globalProperties.__ = (text) => text
  app.config.warnHandler = () => {}
  app.mount(document.createElement('div'))
  return { app, page: page.value }
}

describe("a phone record page's actions, as the palette runs them", () => {
  it("writes an email from the phone's own composer, to a contact's address", () => {
    const { app, page } = mount()
    page.runQuickAction('email', 'asha@example.com')
    expect(composerOpen).toHaveBeenCalledWith('email', 'asha@example.com')
    page.runQuickAction('comment')
    expect(composerOpen).toHaveBeenLastCalledWith('comment', undefined)
    app.unmount()
  })

  it('offers Details, which opens its sheet', async () => {
    const { app, page } = mount()
    expect(page.quickActions.map((action) => action.key)).toContain('details')
    page.runQuickAction('details')
    await nextTick()
    expect(detailsOpen.value).toBe(true)
    app.unmount()
  })

  it("runs a script tab's action itself, a built-in one by its key", () => {
    const { app, page } = mount()
    const run = vi.fn()
    page.runTabAction({ run })
    expect(run).toHaveBeenCalled()
    page.runTabAction({ key: 'note' })
    expect(openActivityForm).toHaveBeenCalledWith('note', 'CRM Lead', 'L-1')
    app.unmount()
  })
})
