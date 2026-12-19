import { createApp, defineComponent, h, nextTick, ref } from 'vue'

const { router, panel, completeStep, capture } = vi.hoisted(() => ({
  router: { currentRoute: { value: null }, replace: vi.fn() },
  panel: { props: null, emit: null },
  completeStep: vi.fn(),
  capture: vi.fn(),
}))

vi.mock('vue-router', () => ({ useRouter: () => router }))
vi.mock('@/composables/settings', async () => {
  const { ref } = await import('vue')
  return { disableSettingModalOutsideClick: ref(false) }
})
vi.mock('@/composables/onboarding', () => ({
  useCrmOnboarding: () => ({ completeStep }),
}))
vi.mock('@framework/ui/telemetry', () => ({
  useTelemetry: () => ({ capture }),
}))
// the shared panel, standing in so the test sees what the page hands it
vi.mock('@framework/ui/components/EmailAccounts', async () => {
  const { defineComponent } = await import('vue')
  return {
    EmailAccounts: defineComponent({
      props: ['doctype', 'dirty', 'extraFields'],
      emits: ['update:dirty', 'created'],
      setup(props, { emit }) {
        panel.props = props
        panel.emit = emit
        return () => null
      },
    }),
  }
})

import EmailConfig from '@/components/Settings/EmailConfig.vue'
import { disableSettingModalOutsideClick } from '@/composables/settings'

function mount(route = {}) {
  router.currentRoute.value = { path: '/leads', query: {}, hash: '', ...route }
  const app = createApp(EmailConfig)
  app.mount(document.createElement('div'))
  return app
}

beforeEach(() => {
  vi.clearAllMocks()
  disableSettingModalOutsideClick.value = false
})

it('shows the shared Email Accounts panel for mail that is not appended to a doctype', () => {
  const app = mount()
  expect(panel.props.doctype).toBe('')
  app.unmount()
})

it("offers each mailbox's own Create Lead from Incoming Emails switch", () => {
  const app = mount()
  expect(panel.props.extraFields).toEqual(['create_lead_from_incoming_email'])
  app.unmount()
})

it('keeps Settings open while the panel has unsaved changes', async () => {
  const app = mount()
  panel.emit('update:dirty', true)
  await nextTick()
  expect(disableSettingModalOutsideClick.value).toBe(true)
  expect(panel.props.dirty).toBe(true)
  panel.emit('update:dirty', false)
  await nextTick()
  expect(disableSettingModalOutsideClick.value).toBe(false)
  app.unmount()
})

it('a new mailbox completes the onboarding step and names its provider', () => {
  const app = mount()
  panel.emit('created', 'GMail')
  expect(completeStep).toHaveBeenCalledWith('connect_your_email')
  expect(capture).toHaveBeenCalledWith('email_account_created', {
    provider: 'GMail',
  })
  app.unmount()
})

it('a Custom email mailbox is reported as Custom', () => {
  const app = mount()
  panel.emit('created', '')
  expect(capture).toHaveBeenCalledWith('email_account_created', {
    provider: 'Custom',
  })
  app.unmount()
})

it('drops the sign-in result from the route once the panel has it', () => {
  const app = mount({
    query: {
      email_oauth: 'connected',
      email_oauth_mailbox: 'sales@example.com',
      email_oauth_provider: 'google',
      view: 'list',
    },
    hash: '#settings/email-accounts',
  })
  expect(router.replace).toHaveBeenCalledWith({
    path: '/leads',
    query: { view: 'list' },
    hash: '#settings/email-accounts',
  })
  app.unmount()
})

it('leaves the route alone without a sign-in result', () => {
  const app = mount({ query: { view: 'list' } })
  expect(router.replace).not.toHaveBeenCalled()
  app.unmount()
})
