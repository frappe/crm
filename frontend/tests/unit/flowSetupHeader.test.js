import { afterEach, describe, expect, it, vi } from 'vitest'
import {
  computed,
  createApp,
  defineComponent,
  h,
  nextTick,
  reactive,
} from 'vue'

const menu = {}
const status = reactive({ data: {} })

vi.mock('frappe-ui', () => ({
  Button: defineComponent({
    props: ['label', 'disabled', 'tooltip'],
    emits: ['click'],
    setup(props, { emit, attrs }) {
      return () =>
        h(
          'button',
          {
            disabled: props.disabled,
            title: props.tooltip,
            'aria-current': attrs['aria-current'],
            onClick: () => emit('click'),
          },
          props.label,
        )
    },
  }),
  Dropdown: defineComponent({
    props: ['options'],
    setup(props, { slots }) {
      return () => {
        menu.options = props.options
        return h('div', slots.default?.())
      }
    },
  }),
  useColorScheme: () => ({
    resolvedColorScheme: computed(() => 'light'),
    setColorScheme: vi.fn(),
  }),
}))
vi.mock('vue-router', () => ({ useRouter: () => ({ push: vi.fn() }) }))
vi.mock('@/components/BrandLogo.vue', () => ({
  default: defineComponent(() => () => h('i')),
}))

const { default: FlowSetupHeader } = await import(
  '@/components/FlowSetup/FlowSetupHeader.vue'
)

let app
let root
afterEach(() => {
  app?.unmount()
  root?.remove()
})

async function mountHeader(switches, open) {
  const setup = {
    state: reactive({ busy: false }),
    setupPreview: { brand: {} },
    isCompleted: computed(() => false),
    openSection: computed(() => open),
    isDone: (key) => key === 'website',
    getStepSwitch: (key) => switches[key] ?? null,
    switchToStep: vi.fn(),
    status,
  }
  root = document.createElement('div')
  document.body.append(root)
  app = createApp(FlowSetupHeader)
  app.config.globalProperties.__ = (text) => text
  app.provide('flowSetup', setup)
  app.mount(root)
  await nextTick()
  const step = (label) =>
    [...root.querySelectorAll('nav button')].find(
      (b) => b.textContent === label,
    )
  return { setup, step }
}

describe('FlowSetupHeader', () => {
  it('lets a step be clicked only when it has a switch, and runs it', async () => {
    // Changing Website, set aside from Leads; Owners is done
    const { setup, step } = await mountHeader(
      { leads: 'back', owners: 'change' },
      'website',
    )
    expect(step('Website').disabled).toBe(true)
    expect(step('Owners').disabled).toBe(false)
    expect(step('Owners').title).toBe('Change')
    expect(step('Leads').disabled).toBe(false)
    expect(step('Team').disabled).toBe(true)
    expect(step('Ready').disabled).toBe(true)
    expect(step('Leads').title).toBe('Go back')
    expect(step('Website').getAttribute('aria-current')).toBe('step')
    step('Leads').click()
    expect(setup.switchToStep).toHaveBeenCalledWith('leads')
  })

  it('shows Restart setup only when the site keeps a restart page', async () => {
    const labels = () => menu.options.map((o) => o.label)
    status.data = { has_restart_page: false }
    await mountHeader({}, 'website')
    expect(labels()).not.toContain('Restart setup')
    status.data = { has_restart_page: true }
    await nextTick()
    expect(labels()).toContain('Restart setup')
  })
})
