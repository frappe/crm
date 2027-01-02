import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createApp, defineComponent, h, nextTick, reactive } from 'vue'

const host = vi.hoisted(() => ({
  hooks: null,
  call: vi.fn(),
  request: vi.fn(),
  capture: vi.fn(),
  importOldEmailDrafts: vi.fn(),
  openSettings: vi.fn(),
  send: vi.fn(),
  notifyEmailSent: vi.fn(),
  getUnsubscribedEmails: vi.fn(),
  closeEmail: vi.fn(),
  backClose: null,
  isPhone: null,
  state: null,
  user: null,
}))

// keeps the hooks CRM hands the writer
vi.mock('@framework/ui/components/Composer', async () => {
  const { defineComponent, reactive } = await import('vue')
  host.state = reactive({ open: false })
  return {
    closeEmail: host.closeEmail,
    emailWriterState: host.state,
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
vi.mock('frappe-ui', () => ({ call: host.call, frappeRequest: host.request }))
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
vi.mock('@/composables/recordEmail', async (importOriginal) => ({
  ...(await importOriginal()),
  getSenders: vi.fn(),
  getUnsubscribedEmails: host.getUnsubscribedEmails,
  notifyEmailSent: host.notifyEmailSent,
}))
vi.mock('@/composables/phone', async () => {
  const { ref } = await import('vue')
  host.isPhone = ref(false)
  return {
    isPhone: host.isPhone,
    useBackClose: (isOpen, close) => (host.backClose = { isOpen, close }),
  }
})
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
      host.request,
      host.capture,
      host.importOldEmailDrafts,
      host.openSettings,
      host.send,
      host.notifyEmailSent,
    ])
      mock.mockReset()
    host.importOldEmailDrafts.mockResolvedValue()
    host.isPhone.value = false
    host.state.open = false
    window.doctype_slugs = { contact: 'Contact', 'follow-up': 'Follow-up' }
    mountWriter()
  })

  afterEach(() => app.unmount())

  it("checks recipients with CRM's unsubscribed list", () => {
    expect(host.hooks.unsubscribed).toBe(host.getUnsubscribedEmails)
  })

  it("opens CRM's new template form for the doctype from Create", () => {
    host.hooks.createTemplate('Contact')
    expect(host.openSettings).toHaveBeenCalledWith('email-templates')
    expect(host.send).toHaveBeenCalledWith('email_template_page', {
      page: 'new-template',
      reference_doctype: 'Contact',
    })
  })

  it('gives the signature under an empty paragraph, where the user writes', async () => {
    host.request.mockResolvedValue(
      '<br><p class="signature">Regards,\nJane</p>',
    )
    expect(await host.hooks.signature()).toBe(
      '<p></p><p class="signature">Regards,<br>Jane</p>',
    )
    expect(host.request).toHaveBeenCalledWith({
      url: '/api/method/crm.api.activity.ui.get_user_signature',
      method: 'GET',
    })
  })

  it('gives no signature when the user has none', async () => {
    host.request.mockResolvedValue(null)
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
    expect(host.importOldEmailDrafts).toHaveBeenCalledWith(
      'jane@example.com',
      expect.objectContaining({ doctypes: ['Contact', 'Follow-up'] }),
    )
    host.user.email = 'jane@acme.com'
    await nextTick()
    expect(host.importOldEmailDrafts).toHaveBeenLastCalledWith(
      'jane@acme.com',
      expect.anything(),
    )
  })

  it("reads the user's signature for the import", async () => {
    const [, { loadSignature }] = host.importOldEmailDrafts.mock.calls[0]
    host.request.mockResolvedValue('<p>Regards</p>')
    expect(await loadSignature()).toBe('<p>Regards</p>')
    expect(host.request).toHaveBeenCalledWith({
      url: '/api/method/crm.api.activity.ui.get_user_signature',
      method: 'GET',
    })
  })

  it('closes the open writer on Back, on a phone only', () => {
    const { isOpen, close } = host.backClose
    host.state.open = true
    expect(isOpen()).toBe(false)
    host.isPhone.value = true
    expect(isOpen()).toBe(true)
    host.state.open = false
    expect(isOpen()).toBe(false)
    expect(close).toBe(host.closeEmail)
  })
})
