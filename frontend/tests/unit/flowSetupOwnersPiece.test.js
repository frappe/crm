import { afterEach, describe, expect, it, vi } from 'vitest'
import { createApp, h, nextTick, reactive } from 'vue'

const ME = 'sara@brightdesk.in'
const call = vi.fn(() =>
  Promise.resolve({ assigned: 4, failed: [], remaining: 0 }),
)

// renders its attributes, so tests read labels off the DOM and click buttons
const stub = (tag) => ({
  inheritAttrs: false,
  setup:
    (_, { attrs }) =>
    () =>
      h(tag, attrs),
})

vi.mock('frappe-ui', () => ({
  call: (...args) => call(...args),
  toast: { error: vi.fn() },
  Button: stub('button'),
  Checkbox: stub('div'),
  Radio: stub('div'),
  RadioGroup: stub('div'),
  Select: stub('div'),
}))
vi.mock('@/stores/session', () => ({ sessionStore: () => ({ user: ME }) }))

const { default: OwnersPiece } = await import(
  '@/components/FlowSetup/pieces/OwnersPiece.vue'
)

const RULE_ON = {
  setup_steps: { team: 'done' },
  users: [{ name: ME, full_name: 'Sara Ali' }],
  invitations: [],
  lead_owner_rules: [
    { name: 'New leads', rule: 'Round Robin', disabled: 0, users: [ME] },
  ],
  unowned_leads: 4,
}

describe('owners piece after a reload', () => {
  let app
  let root

  function mountPiece({ status, change = false }) {
    const setup = {
      status,
      state: reactive({
        busy: false,
        steps: {},
        open: { key: 'owners', change },
      }),
      setupPreview: reactive({ owners: { mode: '', users: [] } }),
      say: vi.fn(),
      finishPiece: vi.fn(() => Promise.resolve(true)),
      cancelChange: vi.fn(),
    }
    root = document.createElement('div')
    app = createApp(OwnersPiece)
    app.config.globalProperties.__ = __
    app.provide('flowSetup', setup)
    app.mount(root)
    return setup
  }

  const button = (label) => root.querySelector(`button[label="${label}"]`)

  afterEach(() => {
    app?.unmount()
    call.mockClear()
  })

  it('asks the share question again once the fresh status has the rule on', async () => {
    const status = reactive({ data: { ...RULE_ON }, fetched: false })
    const setup = mountPiece({ status })
    await nextTick()
    expect(button('Share them')).toBeNull()

    status.fetched = true
    await nextTick()
    expect(setup.say.mock.calls).toEqual([
      ['ok', 'New leads go to Sara Ali'],
      ['flow', '4 leads have no owner yet. Share them out the same way?'],
    ])
    status.data = { ...RULE_ON }
    await nextTick()
    expect(setup.say).toHaveBeenCalledTimes(2)

    button('Share them').click()
    await vi.waitFor(() => expect(setup.finishPiece).toHaveBeenCalled())
    expect(call).toHaveBeenCalledWith(
      'crm.api.setup.owners.assign_unowned_leads',
      { users: [ME] },
    )
  })

  it('stays on the picks on a Change', async () => {
    const status = reactive({ data: { ...RULE_ON }, fetched: true })
    const setup = mountPiece({ status, change: true })
    await nextTick()
    expect(setup.say).not.toHaveBeenCalled()
    expect(button('Share them')).toBeNull()
  })

  it('stays on the picks when every lead has an owner', async () => {
    const status = reactive({
      data: { ...RULE_ON, unowned_leads: 0 },
      fetched: true,
    })
    const setup = mountPiece({ status })
    await nextTick()
    expect(setup.say).not.toHaveBeenCalled()
    expect(button('Turn on')).not.toBeNull()
  })
})
