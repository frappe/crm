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
const { getHeaderSections } = await import('@/components/FlowSetup/steps')

let app
let root
afterEach(() => {
  app?.unmount()
  root?.remove()
})

async function mountHeader(
  switches,
  open,
  { steps = {}, completed = false } = {},
) {
  const setup = {
    state: reactive({ busy: false, steps }),
    setupPreview: { brand: {} },
    isCompleted: computed(() => completed),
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
      { steps: { describe: 'skipped' } },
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

  it('reads Website › About you › Review › Ready on the describe-first path', async () => {
    const labels = () =>
      [...root.querySelectorAll('nav button')].map((b) => b.textContent)
    await mountHeader({}, 'about', { steps: { website: 'done' } })
    expect(labels()).toEqual(['Website', 'About you', 'Review', 'Ready'])
  })

  it('marks Review the current step while the review list is open', async () => {
    const { step } = await mountHeader({}, 'review', {
      steps: { website: 'done', describe: 'done' },
    })
    expect(step('Review').getAttribute('aria-current')).toBe('step')
    expect(step('About you').getAttribute('aria-current')).toBeNull()
  })

  it('reads the step-by-step path on a completed setup reopened from Home', async () => {
    const labels = () =>
      [...root.querySelectorAll('nav button')].map((b) => b.textContent)
    await mountHeader({}, 'website', {
      steps: { website: 'done' },
      completed: true,
    })
    expect(labels()).toEqual(['Website', 'Leads', 'Team', 'Owners', 'Ready'])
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

describe('getHeaderSections', () => {
  const keys = (steps) => getHeaderSections(steps).map((section) => section.key)
  const STEP_PATH = ['website', 'leads', 'team', 'owners', 'ready']
  const DESCRIBE_PATH = ['website', 'about', 'review', 'ready']

  it('is the describe-first path from the start of a fresh run', () => {
    expect(keys({})).toEqual(DESCRIBE_PATH)
    expect(keys({ sample_data: 'done' })).toEqual(DESCRIBE_PATH)
    expect(keys({ website: 'done' })).toEqual(DESCRIBE_PATH)
    expect(keys({ website: 'done', describe: 'done' })).toEqual(DESCRIBE_PATH)
  })

  it('is the step-by-step path on a completed setup reopened from Home', () => {
    const completed = { completed: true }
    expect(getHeaderSections({}, completed).map((s) => s.key)).toEqual(
      STEP_PATH,
    )
    expect(
      getHeaderSections({ website: 'done' }, completed).map((s) => s.key),
    ).toEqual(STEP_PATH)
  })

  it('is the step-by-step path after Step by step, or once Channels is answered', () => {
    expect(keys({ website: 'done', describe: 'skipped' })).toEqual(STEP_PATH)
    const answered = { website: 'done', describe: 'done', channels: 'done' }
    expect(keys(answered)).toEqual(STEP_PATH)
    // a site past Channels that never had the card
    expect(keys({ website: 'done', channels: 'done' })).toEqual(STEP_PATH)
  })
})
