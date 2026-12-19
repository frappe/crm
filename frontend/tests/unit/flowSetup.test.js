import { beforeEach, describe, expect, it, vi } from 'vitest'
import { nextTick, reactive } from 'vue'

// set_step echoes the stored statuses back, as the server does
let stored = {}
const call = vi.fn((method, args) => {
  if (method === 'crm.api.setup.set_step') {
    stored = { ...stored, [args.step]: args.status }
    return Promise.resolve({ setup_steps: stored })
  }
  return Promise.resolve({ setup_steps: stored })
})
const status = reactive({ data: null, reload: vi.fn() })

vi.mock('frappe-ui', () => ({
  call: (...args) => call(...args),
  createResource: () => status,
  toast: { error: vi.fn() },
}))

const { createFlowSetup, getGuidedStep } = await import(
  '@/components/FlowSetup/flowSetup'
)
const { getNextPieceKey } = await import('@/components/FlowSetup/steps')

function start(data = { setup_mode: null, setup_steps: {} }) {
  stored = { ...data.setup_steps }
  status.data = data
  const onGuided = vi.fn()
  return { setup: createFlowSetup({ onGuided }), onGuided }
}

const flowLines = (setup) =>
  setup.state.messages.filter((m) => m.kind === 'flow').map((m) => m.text)

beforeEach(() => {
  call.mockClear()
  window.needs_password_setup = false
})

describe('Flow setup steps', () => {
  it('opens the first piece with no status, Ready when all have one', () => {
    expect(getNextPieceKey({})).toBe('website')
    expect(getNextPieceKey({ website: 'done', channels: 'done' })).toBe('email')
    const all = Object.fromEntries(
      ['website', 'channels', 'email', 'form', 'import', 'team', 'owners'].map(
        (key) => [key, 'skipped'],
      ),
    )
    expect(getNextPieceKey(all)).toBe('ready')
  })

  it('shows the welcome on a new setup and resumes a started one', () => {
    expect(start().setup.state.phase).toBe('welcome')

    const { setup } = start({
      setup_mode: 'flow',
      setup_steps: { website: 'done' },
    })
    expect(setup.state.phase).toBe('chat')
    expect(setup.state.open.key).toBe('channels')
    expect(setup.isDone('website')).toBe(true)
  })

  it('moves on when the fresh status differs from the cached one', async () => {
    const { setup, onGuided } = start()
    expect(setup.state.phase).toBe('welcome')
    status.data = { setup_mode: 'guided', setup_steps: {} }
    await nextTick()
    expect(onGuided).toHaveBeenCalledWith('connect_email')
  })

  it('sends a guided setup back to guided Setup at its next step', () => {
    const { onGuided } = start({
      setup_mode: 'guided',
      setup_steps: { website: 'done', email: 'done' },
    })
    expect(onGuided).toHaveBeenCalledWith('bring_leads')
  })

  it('opens the picked branches after Channels, then the team', async () => {
    const { setup } = start()
    await setup.startWithFlow()
    expect(call).toHaveBeenCalledWith('crm.api.setup.start_setup', {
      setup_mode: 'flow',
    })
    await setup.finishPiece('website', { line: 'Saved' })
    await setup.finishPiece('channels', {
      steps: { email: 'skipped' },
      queue: ['form', 'import'],
    })
    expect(setup.state.open.key).toBe('form')
    expect(setup.isDone('leads')).toBe(false)
    await setup.skipPiece('form', 'Skip the form')
    expect(setup.state.open.key).toBe('import')
    await setup.finishPiece('import')
    expect(setup.state.open.key).toBe('team')
    expect(setup.isDone('leads')).toBe(true)
  })

  it('reopens a done piece on Change and comes back after', async () => {
    const { setup } = start({
      setup_mode: 'flow',
      setup_steps: { website: 'done', channels: 'done', email: 'skipped' },
    })
    await setup.finishPiece('form')
    await setup.finishPiece('import')
    expect(setup.state.open.key).toBe('team')

    setup.startChange('website')
    expect(setup.state.open).toMatchObject({
      key: 'website',
      change: true,
      resume: 'team',
    })
    await setup.finishPiece('website', { line: 'Brand saved' })
    expect(setup.state.open.key).toBe('team')
    expect(flowLines(setup).at(-1)).toBe('Back to your team.')

    setup.startChange('owners')
    expect(setup.state.open.key).toBe('team')
  })

  it('keeps a piece as it was on cancel', () => {
    const { setup } = start({
      setup_mode: 'flow',
      setup_steps: { website: 'done' },
    })
    setup.startChange('website')
    setup.cancelChange()
    expect(setup.state.open).toMatchObject({ key: 'channels', change: false })
  })

  it('falls back when Flow cannot start, and hands over to guided Setup', async () => {
    const { setup, onGuided } = start()
    call.mockRejectedValueOnce(new Error('no model'))
    await setup.startWithFlow()
    expect(setup.state.down).toBe(true)
    expect(setup.state.phase).toBe('chat')

    await setup.setUpMyself()
    expect(call).toHaveBeenLastCalledWith('crm.api.setup.start_setup', {
      setup_mode: 'guided',
    })
    expect(onGuided).toHaveBeenCalledWith('connect_email')
  })

  it('sends typed text through the answer seam', async () => {
    const { setup } = start({ setup_mode: 'flow', setup_steps: {} })
    setup.answer = vi.fn(async () => 'Sure, **later** works.')
    await setup.send('Can I add WhatsApp later?')
    expect(setup.answer).toHaveBeenCalledWith('Can I add WhatsApp later?', {
      step: 'website',
      preview: setup.setupPreview,
    })
    expect(setup.state.messages.at(-1)).toMatchObject({
      kind: 'answer',
      text: 'Sure, **later** works.',
    })
  })
})

describe('guided Setup step after the Flow path', () => {
  it('picks the first guided step the Flow path did not cover', () => {
    expect(getGuidedStep({})).toBe('connect_email')
    expect(getGuidedStep({ email: 'skipped' })).toBe('bring_leads')
    expect(getGuidedStep({ email: 'done', import: 'done' })).toBe('invite_team')
    window.needs_password_setup = true
    expect(getGuidedStep({})).toBeUndefined()
  })
})
