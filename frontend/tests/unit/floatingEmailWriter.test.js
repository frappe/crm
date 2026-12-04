import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createApp, defineComponent, h, nextTick, reactive } from 'vue'

const host = vi.hoisted(() => ({
  hooks: null,
  call: vi.fn(),
  capture: vi.fn(),
  importOldEmailDrafts: vi.fn(),
  openSettings: vi.fn(),
  send: vi.fn(),
  notifyEmailSent: vi.fn(),
  user: null,
}))

// keeps the hooks CRM hands the writer
vi.mock('@framework/ui/components/Composer', async () => {
  const { defineComponent } = await import('vue')
  return {
    EmailComposerHost: defineComponent({
      inheritAttrs: false,
      setup(_, { attrs }) {
        host.hooks = attrs
        return () => null
      },
    }),
  }
})
vi.mock('@framework/ui/telemetry', () => ({
  useTelemetry: () => ({ capture: host.capture }),
}))
vi.mock('frappe-ui', () => ({ call: host.call }))
vi.mock('vue-router', () => ({ useRouter: () => ({ push: vi.fn() }) }))
vi.mock('@/stores/users', () => ({
  usersStore: () => ({ getUser: () => host.user }),
}))
vi.mock('@/composables/emailSubject', () => ({
  getWriterSubject: vi.fn(),
  loadUserEmailSubjects: vi.fn(),
}))
vi.mock('@/composables/oldEmailDrafts', () => ({
  importOldEmailDrafts: host.importOldEmailDrafts,
}))
vi.mock('@/composables/settings', () => ({ openSettings: host.openSettings }))
vi.mock('@/composables/useBroadcast', () => ({
  useBroadcast: () => ({ send: host.send }),
}))
vi.mock('@/composables/recordEmail', () => ({
  getSenders: vi.fn(),
  getUnsubscribedEmails: (doctype, name, emails) =>
    host.call('crm.api.get_unsubscribed_emails', { emails, doctype, name }),
  notifyEmailSent: host.notifyEmailSent,
}))
vi.mock('@/components/IconPicker.vue', () => ({ default: {} }))
vi.mock('@/components/Icons/SmileIcon.vue', () => ({ default: {} }))

const { default: FloatingEmailWriter } = await import(
  '@/components/FloatingEmailWriter.vue'
)

let app, root

function mountWriter() {
  root = document.createElement('div')
  app = createApp(
    defineComponent({ setup: () => () => h(FloatingEmailWriter) }),
  )
  app.config.warnHandler = () => {}
  app.mount(root)
}

describe('FloatingEmailWriter', () => {
  beforeEach(() => {
    host.user = reactive({ name: 'jane', email: 'jane@example.com' })
    for (const mock of [
      host.call,
      host.capture,
      host.importOldEmailDrafts,
      host.openSettings,
      host.send,
      host.notifyEmailSent,
    ])
      mock.mockReset()
    mountWriter()
  })

  afterEach(() => app.unmount())

  it("checks recipients with CRM's unsubscribed list", async () => {
    host.call.mockResolvedValue(['ada@example.com'])
    const found = await host.hooks.unsubscribed('Contact', 'Ada', [
      'ada@example.com',
    ])
    expect(found).toEqual(['ada@example.com'])
    expect(host.call).toHaveBeenCalledWith('crm.api.get_unsubscribed_emails', {
      emails: ['ada@example.com'],
      doctype: 'Contact',
      name: 'Ada',
    })
  })

  it("opens CRM's new template form for the doctype from Create", () => {
    host.hooks.createTemplate('Contact')
    expect(host.openSettings).toHaveBeenCalledWith('email-templates')
    expect(host.send).toHaveBeenCalledWith('email_template_page', {
      page: 'new-template',
      reference_doctype: 'Contact',
    })
  })

  it('gives the signature in a .signature element', async () => {
    host.call.mockResolvedValue('<p>Regards,\nJane</p>')
    const html = await host.hooks.signature()
    const body = new DOMParser().parseFromString(html, 'text/html').body
    expect(body.querySelector('.signature').innerHTML).toBe(
      '<p>Regards,<br>Jane</p>',
    )
    expect(body.textContent).toBe(body.querySelector('.signature').textContent)
  })

  it('gives no signature when the user has none', async () => {
    host.call.mockResolvedValue(null)
    expect(await host.hooks.signature()).toBe('')
  })

  it('leaves the email telemetry to the writer', () => {
    const sent = { doctype: 'Contact', name: 'Ada', communication: 'C-1' }
    host.hooks.onSent(sent)
    host.hooks.onSent({ ...sent, sendAfter: '2026-12-05 09:00:00' })

    expect(host.notifyEmailSent).toHaveBeenCalledWith(sent)
    expect(host.capture).not.toHaveBeenCalled()
  })

  it("imports the user's old drafts once their email is known", async () => {
    expect(host.importOldEmailDrafts).toHaveBeenCalledWith('jane@example.com')
    host.user.email = 'jane@acme.com'
    await nextTick()
    expect(host.importOldEmailDrafts).toHaveBeenLastCalledWith('jane@acme.com')
  })
})
