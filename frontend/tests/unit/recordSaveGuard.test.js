import { useRecordSave } from '@/composables/recordSave'
import { effectScope, nextTick, reactive } from 'vue'

const guards = vi.hoisted(() => ({ leave: null, update: null }))
const dialogs = vi.hoisted(() => ({ open: false, created: [] }))

vi.mock('vue-router', () => ({
  onBeforeRouteLeave: (guard) => (guards.leave = guard),
  onBeforeRouteUpdate: (guard) => (guards.update = guard),
}))
// the shortcut engine reads it; the real one needs the router
vi.mock('@/composables/phone', () => ({ isPhone: { value: false } }))
vi.mock('@/utils/dialogs', () => ({
  isDialogOpen: () => dialogs.open,
  createDialog: (options) => dialogs.created.push(options),
}))

function setup({ isDirty = false, isActive = true } = {}) {
  const document = reactive({
    doc: { name: 'T-1', title: 'Edited' },
    originalDoc: { name: 'T-1', title: 'Saved' },
    isDirty,
    enriching: false,
    save: { loading: false, submit: vi.fn() },
  })
  const scope = effectScope()
  const options = { isActive: () => isActive, getTitle: () => 'T-1' }
  scope.run(() => useRecordSave(document, options))
  return { document, scope }
}

function pressModS(init = {}) {
  const event = new KeyboardEvent('keydown', {
    key: 's',
    ctrlKey: true,
    cancelable: true,
    ...init,
  })
  window.dispatchEvent(event)
  return event
}

async function settle() {
  for (let tick = 0; tick < 5; tick++) await nextTick()
}

const LEADS = { name: 'Leads', params: {} }
describe('useRecordSave', () => {
  let scope
  beforeEach(() => {
    dialogs.open = false
    dialogs.created = []
  })
  afterEach(() => scope?.stop())

  it('saves on Mod+S when there is something to save', async () => {
    const setupResult = setup({ isDirty: true })
    scope = setupResult.scope
    expect(pressModS().defaultPrevented).toBe(true)
    await settle()
    expect(setupResult.document.save.submit).toHaveBeenCalledOnce()
  })

  it('leaves Mod+S alone while a dialog is open, when inactive, or already handled', async () => {
    let result = setup({ isDirty: true })
    scope = result.scope
    dialogs.open = true
    expect(pressModS().defaultPrevented).toBe(false)
    dialogs.open = false
    const handled = new KeyboardEvent('keydown', {
      key: 's',
      ctrlKey: true,
      cancelable: true,
    })
    handled.preventDefault()
    window.dispatchEvent(handled)
    await settle()
    expect(result.document.save.submit).not.toHaveBeenCalled()
    scope.stop()

    result = setup({ isDirty: true, isActive: false })
    scope = result.scope
    expect(pressModS().defaultPrevented).toBe(false)
  })

  it('lets the reader leave a clean record, or one being saved', () => {
    const { document, scope: s } = setup()
    scope = s
    expect(guards.leave(LEADS)).toBe(true)
    document.isDirty = true
    document.save.loading = true
    expect(guards.leave(LEADS)).toBe(true)
    expect(dialogs.created).toHaveLength(0)
  })

  it('asks before leaving unsaved edits, and discards them on Discard', async () => {
    const { document, scope: s } = setup({ isDirty: true })
    scope = s
    const leaving = guards.leave(LEADS)
    const [dialog] = dialogs.created
    dialog.actions[0].onClick({ close: () => dialog.onClose() })
    expect(await leaving).toBe(true)
    expect(document.isDirty).toBe(false)
    expect(document.doc.title).toBe('Saved')
  })

  it('stays when the reader closes the prompt', async () => {
    const { document, scope: s } = setup({ isDirty: true })
    scope = s
    const leaving = guards.leave(LEADS)
    dialogs.created[0].onClose()
    expect(await leaving).toBe(false)
    expect(document.isDirty).toBe(true)
  })

  it('keeps the edits, without asking, when a record dialog opens over the page', () => {
    const { scope: s } = setup({ isDirty: true })
    scope = s
    expect(guards.leave({ name: 'Task', params: { taskId: '7' } })).toBe(true)
    expect(dialogs.created).toHaveLength(0)
  })

  it('asks before opening another record on the same route, not on a hash change', () => {
    const { scope: s } = setup({ isDirty: true })
    scope = s
    const here = { path: '/crm/todo/T-1' }
    expect(
      guards.update({ path: '/crm/todo/T-1', hash: '#settings' }, here),
    ).toBe(true)
    expect(guards.update({ path: '/crm/todo/T-2' }, here)).toBeInstanceOf(
      Promise,
    )
    expect(dialogs.created).toHaveLength(1)
  })
})
