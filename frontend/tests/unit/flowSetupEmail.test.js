import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createApp, reactive } from 'vue'

const call = vi.fn()
const frappeRequest = vi.fn()
const capture = vi.fn()
const completeStep = vi.fn()
const controller = reactive({})
const oneClick = reactive({ data: {}, loading: false })

vi.mock('frappe-ui', () => ({
  call: (...args) => call(...args),
  frappeRequest: (...args) => frappeRequest(...args),
  toast: { error: vi.fn() },
}))
vi.mock('@framework/ui/components/EmailAccounts', () => ({
  useEmailAccounts: () => controller,
  useOneClick: () => oneClick,
}))
vi.mock('@framework/ui/components/EmailAccounts/services', () => ({
  isConnectedResult: (result) =>
    ['connected', 'connected_receive_only'].includes(result),
  oauthMessage: (result) => `message:${result}`,
  oauthHelpLink: () => undefined,
  errorText: (error) => error?.message ?? '',
}))
vi.mock('@framework/ui/telemetry', () => ({
  useTelemetry: () => ({ capture }),
}))
vi.mock('@/composables/onboarding', () => ({
  useCrmOnboarding: () => ({ completeStep }),
}))

const pieceModule = await import(
  '@/components/FlowSetup/pieces/email/emailPiece'
)
const { useEmailPiece } = await import(
  '@/components/FlowSetup/pieces/email/useEmailPiece'
)

const ACCOUNT = {
  name: 'Sales',
  email_id: 'sara@acme.com',
  enable_incoming: 1,
  enable_outgoing: 1,
  create_lead_from_incoming_email: 0,
}
const CANDIDATES = [
  { email: 'ravi@delhi.in', sender_name: 'Ravi Kumar', subject: 'Pricing' },
  { email: 'ana@lisbon.pt', sender_name: '', subject: 'Demo?' },
]

let app
let setup

function mountPiece({
  accounts = [],
  change = false,
  status = { data: { email_accounts: accounts }, fetched: true },
} = {}) {
  setup = {
    state: reactive({ busy: false, steps: {}, open: { key: 'email', change } }),
    setupPreview: reactive({
      leads: [{ name: 'Sheet row', source: 'import' }],
    }),
    status,
    say: vi.fn(),
    finishPiece: vi.fn(() => Promise.resolve(true)),
    skipPiece: vi.fn(() => Promise.resolve(true)),
    cancelChange: vi.fn(),
  }
  let email
  app = createApp({
    setup() {
      email = useEmailPiece()
      return () => null
    },
  })
  app.provide('flowSetup', setup)
  app.mount(document.createElement('div'))
  return email
}

function answer(results) {
  call.mockImplementation((method, args) => {
    if (method === 'crm.api.setup.channels.finish_email_setup')
      return Promise.resolve({ ...ACCOUNT, name: args.email_account })
    if (method === 'crm.api.setup.channels.create_leads_from_senders')
      return Promise.resolve({
        leads: args.senders.map((email) => ({ email })),
        skipped: [],
      })
    return Promise.resolve(results?.[method])
  })
}

const flush = () => new Promise((resolve) => setTimeout(resolve, 0))

beforeEach(() => {
  Object.assign(controller, {
    signIn: null,
    accounts: [],
    error: null,
    load: vi.fn(),
    connect: vi.fn(() => Promise.resolve(true)),
    pull: vi.fn(() => Promise.resolve()),
  })
  oneClick.data = {}
  frappeRequest.mockResolvedValue(CANDIDATES)
  answer()
})

afterEach(() => {
  app?.unmount()
  vi.clearAllMocks()
  vi.useRealTimers()
})

describe('email piece helpers', () => {
  it('puts Google first and makes only the first button solid', () => {
    const buttons = pieceModule.getOneClickButtons({
      'Yahoo Mail': { label: 'Yahoo' },
      'Outlook.com': { label: 'Outlook' },
      GMail: { label: 'Gmail' },
    })
    expect(buttons.map((button) => button.label)).toEqual([
      'Continue with Google',
      'Continue with Microsoft',
      'Continue with Yahoo',
    ])
    expect(buttons.map((button) => button.variant)).toEqual([
      'solid',
      'ghost',
      'ghost',
    ])
    expect(buttons[1].formService).toBe('Outlook')
  })

  it('offers no one-click button off Frappe Cloud v2', () => {
    expect(pieceModule.getOneClickButtons({})).toEqual([])
  })

  it('finds the signed-in mailbox whatever its case, else the newest inbox', () => {
    const accounts = [
      { name: 'B', email_id: 'b@x.com', enable_incoming: 0 },
      { name: 'A', email_id: 'Sara@Acme.com', enable_incoming: 1 },
    ]
    expect(
      pieceModule.findSignedInAccount(accounts, 'sara@acme.com').name,
    ).toBe('A')
    expect(pieceModule.findSignedInAccount(accounts, null).name).toBe('A')
    expect(pieceModule.findSignedInAccount(accounts, 'z@x.com')).toBeNull()
  })

  it('replaces only its own preview rows', () => {
    const leads = [
      { name: 'Old', source: 'email' },
      { name: 'Sheet', source: 'import' },
    ]
    const mine = pieceModule.getPreviewLeads(CANDIDATES, {
      'ana@lisbon.pt': true,
    })
    expect(pieceModule.mergePreviewLeads(leads, mine)).toEqual([
      { name: 'Sheet', source: 'import' },
      {
        name: 'ana@lisbon.pt',
        organization: '',
        source: 'email',
        status: 'New',
      },
    ])
  })

  it('tells a personal Gmail address from a Workspace one', () => {
    expect(pieceModule.getGmailKind(' sara@gmail.com ')).toBe('personal')
    expect(pieceModule.getGmailKind('sara@GoogleMail.com')).toBe('personal')
    expect(pieceModule.getGmailKind('sara@acme.com')).toBe('company')
    expect(pieceModule.getGmailKind('sara@')).toBeNull()
  })

  it('words the result line by count and switch', () => {
    expect(pieceModule.getDoneLine(12, true)).toBe(
      '12 leads added from email · new senders become leads',
    )
    expect(pieceModule.getDoneLine(1, false)).toBe('1 lead added from email')
    expect(pieceModule.getDoneLine(0, true)).toBe(
      'No leads added from email · new senders become leads',
    )
    expect(pieceModule.getChangeLine('sara@acme.com', 0, false)).toBe(
      'Inbox sara@acme.com · new senders stay out of leads',
    )
    expect(pieceModule.getAddLabel(0)).toBe('Add leads')
    expect(pieceModule.getAddLabel(3)).toBe('Add 3 leads')
  })
})

describe('email piece', () => {
  it('opens on the form off Frappe Cloud v2, on sign-in buttons on it', async () => {
    let email = mountPiece()
    await email.start()
    expect(email.piece.stage).toBe('form')
    app.unmount()

    oneClick.data = { GMail: { label: 'Gmail' } }
    email = mountPiece()
    await email.start()
    expect(email.piece.stage).toBe('connect')
  })

  it('reads an inbox the site already has, ticks all and previews them', async () => {
    const email = mountPiece({ accounts: [ACCOUNT] })
    await email.start()
    expect(call).not.toHaveBeenCalledWith(
      'crm.api.setup.channels.finish_email_setup',
      expect.anything(),
    )
    expect(frappeRequest).toHaveBeenCalledWith({
      url: 'crm.api.setup.channels.get_lead_candidates',
      method: 'GET',
      params: { email_account: 'Sales', limit: 100 },
    })
    expect(email.piece.stage).toBe('pick')
    expect(email.piece.existing).toBe(true)
    expect(email.picks.value).toEqual(['ravi@delhi.in', 'ana@lisbon.pt'])
    await flush()
    expect(setup.setupPreview.leads.map((lead) => lead.name)).toEqual([
      'Sheet row',
      'Ravi Kumar',
      'ana@lisbon.pt',
    ])
  })

  it('adds the ticked senders, then finishes with their count', async () => {
    const email = mountPiece({ accounts: [ACCOUNT] })
    await email.start()
    email.piece.picked['ana@lisbon.pt'] = false
    await email.save(email.picks.value)
    expect(call).toHaveBeenCalledWith(
      'crm.api.setup.channels.create_leads_from_senders',
      {
        email_account: 'Sales',
        senders: ['ravi@delhi.in'],
        create_lead_from_incoming_email: true,
      },
    )
    expect(setup.finishPiece).toHaveBeenCalledWith('email', {
      line: '1 lead added from email · new senders become leads',
      applying: 'Adding your leads',
    })
  })

  it('skips with no senders, keeps the switch and clears its preview rows', async () => {
    const email = mountPiece({ accounts: [ACCOUNT] })
    await email.start()
    email.piece.autoLead = false
    await email.save([])
    expect(call).toHaveBeenCalledWith(
      'crm.api.setup.channels.create_leads_from_senders',
      {
        email_account: 'Sales',
        senders: [],
        create_lead_from_incoming_email: false,
      },
    )
    expect(setup.setupPreview.leads).toEqual([
      { name: 'Sheet row', source: 'import' },
    ])
    expect(setup.finishPiece).toHaveBeenCalledWith('email', {
      line: 'No leads added from email',
    })
  })

  it('picks up a sign-in on the way back and finishes the mailbox setup', async () => {
    controller.signIn = {
      result: 'connected',
      mailbox: 'Sara@Acme.com',
      provider: 'google',
      started: true,
    }
    const candidates = frappeRequest.getMockImplementation()
    frappeRequest.mockImplementation((request) =>
      request.url === 'frappe.client.get_list'
        ? Promise.resolve([{ ...ACCOUNT, service: 'GMail' }])
        : candidates(request),
    )
    const email = mountPiece()
    await email.start()
    await flush()
    expect(setup.say).toHaveBeenCalledWith('ok', 'Connected sara@acme.com')
    expect(call).toHaveBeenCalledWith(
      'crm.api.setup.channels.finish_email_setup',
      { email_account: 'Sales' },
    )
    expect(completeStep).toHaveBeenCalledWith('connect_your_email')
    expect(capture).toHaveBeenCalledWith('email_account_created', {
      provider: 'GMail',
      receive_only: false,
    })
    expect(controller.load).not.toHaveBeenCalled()
    expect(email.piece.stage).toBe('pick')
  })

  it('shows a failed sign-in in the kit wording and lets the user try again', async () => {
    oneClick.data = { GMail: { label: 'Gmail' } }
    controller.signIn = {
      result: 'imap_disabled',
      mailbox: 'sara@acme.com',
      provider: 'microsoft',
      started: true,
    }
    const email = mountPiece({ accounts: [ACCOUNT] })
    await email.start()
    expect(email.piece.stage).toBe('connect')
    expect(email.piece.signInFailure.message).toBe('message:imap_disabled')
    expect(capture).toHaveBeenCalledWith('setup_email_failed', {
      provider: 'Outlook.com',
      stage: 'sign_in_return',
      reason: 'imap_disabled',
    })
  })

  it('reopens the Gmail address step after Google signed in another mailbox', async () => {
    controller.signIn = {
      result: 'wrong_mailbox',
      mailbox: 'sara@acme.com',
      provider: 'google',
      started: true,
    }
    const email = mountPiece({ accounts: [ACCOUNT] })
    await email.start()
    expect(email.piece.stage).toBe('gmail')
    expect(email.piece.gmail).toEqual({
      email: 'sara@acme.com',
      wrongMailbox: true,
    })
    expect(capture).toHaveBeenCalledWith('setup_email_failed', {
      provider: 'GMail',
      stage: 'sign_in_return',
      reason: 'wrong_mailbox',
    })
  })

  it('asks Google for the address first, then signs a Workspace one in for it', async () => {
    oneClick.data = { GMail: { label: 'Gmail' } }
    const email = mountPiece()
    await email.start()
    await email.signInWith(email.oneClickButtons.value[0])
    expect(email.piece.stage).toBe('gmail')
    expect(controller.connect).not.toHaveBeenCalled()
    await email.continueWithGmail(' sara@acme.com ')
    expect(controller.connect).toHaveBeenCalledWith('GMail', 'sara@acme.com')
  })

  it('sends a personal Gmail address to the app password form', async () => {
    oneClick.data = { GMail: { label: 'Gmail' } }
    const email = mountPiece()
    await email.start()
    await email.continueWithGmail('sara@gmail.com')
    expect(controller.connect).not.toHaveBeenCalled()
    expect(email.piece.stage).toBe('form')
    expect(email.piece.formService).toBe('GMail')
    expect(email.piece.formEmail).toBe('sara@gmail.com')
  })

  it('opens the form for the address when Google sign-in is unavailable', async () => {
    controller.connect.mockResolvedValue(false)
    const email = mountPiece()
    await email.continueWithGmail('sara@acme.com')
    expect(email.piece.stage).toBe('form')
    expect(email.piece.formEmail).toBe('sara@acme.com')
    expect(email.piece.formNote).toBe("Gmail sign-in isn't available right now")
  })

  it('takes a sign-in in a Change too: finishes it, waits for mail and ticks all', async () => {
    vi.useFakeTimers()
    controller.signIn = {
      result: 'connected',
      mailbox: 'sara@acme.com',
      provider: 'google',
      started: true,
    }
    frappeRequest.mockImplementation((request) => {
      if (request.url === 'frappe.client.get_list')
        return Promise.resolve([{ ...ACCOUNT, service: 'GMail' }])
      const calls = frappeRequest.mock.calls.length
      return Promise.resolve(calls < 4 ? [] : CANDIDATES)
    })
    const email = mountPiece({ accounts: [ACCOUNT], change: true })
    email.start()
    await vi.advanceTimersByTimeAsync(7000)
    expect(call).toHaveBeenCalledWith(
      'crm.api.setup.channels.finish_email_setup',
      { email_account: 'Sales' },
    )
    expect(controller.pull).toHaveBeenCalledTimes(1)
    expect(email.piece.stage).toBe('pick')
    expect(email.piece.autoLead).toBe(true)
    expect(email.picks.value).toEqual(['ravi@delhi.in', 'ana@lisbon.pt'])
  })

  it('opens the form with a note when one-click sign-in is unavailable', async () => {
    oneClick.data = { 'Outlook.com': { label: 'Outlook' } }
    controller.connect.mockResolvedValue(false)
    const email = mountPiece()
    await email.start()
    await email.signInWith(email.oneClickButtons.value[0])
    expect(email.piece.stage).toBe('form')
    expect(email.piece.formService).toBe('Outlook')
    expect(email.piece.formNote).toBe(
      "Outlook sign-in isn't available right now",
    )
  })

  it('pulls once and asks again while a new inbox is empty', async () => {
    vi.useFakeTimers()
    frappeRequest
      .mockResolvedValueOnce([])
      .mockResolvedValueOnce([])
      .mockResolvedValue(CANDIDATES)
    const email = mountPiece()
    email.formCreated('GMail', ACCOUNT)
    await vi.advanceTimersByTimeAsync(7000)
    expect(controller.pull).toHaveBeenCalledTimes(1)
    expect(frappeRequest).toHaveBeenCalledTimes(3)
    expect(email.piece.stage).toBe('pick')
  })

  it('stops asking after a minute and offers Continue on an empty list', async () => {
    vi.useFakeTimers()
    frappeRequest.mockResolvedValue([])
    const email = mountPiece()
    email.formCreated('GMail', ACCOUNT)
    await vi.advanceTimersByTimeAsync(61000)
    expect(email.piece.stage).toBe('pick')
    expect(email.piece.candidates).toEqual([])
    const calls = frappeRequest.mock.calls.length
    await vi.advanceTimersByTimeAsync(10000)
    expect(frappeRequest.mock.calls.length).toBe(calls)
  })

  it('on a Change, reads the switch from the account and ticks nothing', async () => {
    const email = mountPiece({
      accounts: [{ ...ACCOUNT, create_lead_from_incoming_email: 1 }],
      change: true,
    })
    await email.start()
    expect(email.piece.autoLead).toBe(true)
    expect(email.picks.value).toEqual([])
    await email.save([])
    expect(setup.finishPiece).toHaveBeenCalledWith('email', {
      line: 'Inbox sara@acme.com · new senders become leads',
    })
  })

  it('waits for the fresh status when only a cached one is in', async () => {
    const status = reactive({ data: { email_accounts: [] }, fetched: false })
    status.promise = Promise.resolve().then(() => {
      Object.assign(status, { data: { email_accounts: [ACCOUNT] } })
      status.fetched = true
    })
    const email = mountPiece({ status })
    await email.start()
    expect(email.piece.stage).toBe('pick')
    expect(email.piece.existing).toBe(true)
  })

  it("offers Don't wait only once the new inbox is saved", async () => {
    let finish
    call.mockImplementation(
      () => new Promise((resolve) => (finish = () => resolve(ACCOUNT))),
    )
    frappeRequest.mockReturnValue(new Promise(() => {}))
    const email = mountPiece()
    email.formCreated('GMail', ACCOUNT)
    await flush()
    expect(email.piece.stage).toBe('reading')
    expect(email.piece.account).toBeNull()
    finish()
    await flush()
    expect(email.piece.account.name).toBe('Sales')
  })

  it('reads nothing once the piece closes during the inbox save', async () => {
    let finish
    call.mockImplementation(
      () => new Promise((resolve) => (finish = () => resolve(ACCOUNT))),
    )
    frappeRequest.mockResolvedValue([])
    const email = mountPiece()
    email.formCreated('GMail', ACCOUNT)
    await flush()
    app.unmount()
    finish()
    await flush()
    expect(frappeRequest).not.toHaveBeenCalled()
    expect(controller.pull).not.toHaveBeenCalled()
    expect(email.piece.account).toBeNull()
  })

  it('on a Change, keeps it as it was and drops its preview rows', async () => {
    const email = mountPiece({ accounts: [ACCOUNT], change: true })
    await email.start()
    email.piece.picked['ravi@delhi.in'] = true
    await flush()
    email.step.cancel()
    expect(setup.cancelChange).toHaveBeenCalled()
    // the piece closes once Change is cancelled: closing unsaved drops its rows
    app.unmount()
    app = null
    expect(setup.setupPreview.leads).toEqual([
      { name: 'Sheet row', source: 'import' },
    ])
  })
})
