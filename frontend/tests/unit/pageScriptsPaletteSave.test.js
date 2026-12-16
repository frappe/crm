import { describe, expect, it, vi } from 'vitest'
import { createApp, h, nextTick } from 'vue'

vi.mock('frappe-ui', async () => {
  const { defineComponent, h } = await import('vue')
  return {
    call: vi.fn(() => new Promise(() => {})),
    frappeRequest: vi.fn(() => new Promise(() => {})),
    toast: { error: vi.fn() },
    Badge: defineComponent({ setup: () => () => h('span') }),
    LoadingIndicator: defineComponent({ setup: () => () => h('span') }),
    Button: defineComponent({
      props: ['label'],
      emits: ['click'],
      setup:
        (props, { emit }) =>
        () =>
          h('button', { onClick: () => emit('click') }, props.label),
    }),
  }
})

const {
  SAVED_IN_DIALOG,
  canOpenInDialog,
  getApprovalAnswer,
  getProposed,
  isEdited,
  isWaitingOn,
  openInDialog,
  paletteSaveToOpen,
  takeSaveToOpen,
} = await import('@/components/PageScripts/paletteSave')
const { default: ApprovalCards } = await import(
  '@/components/FlowChat/ApprovalCards.vue'
)

const SAVE = {
  doctype: 'CRM Lead',
  view: 'Form',
  name: 'Lost reason required',
  script: 'export default {}',
}

describe('Page scripts from the palette: the approval answer', () => {
  it('Keep draft as Flow wrote it approves: Flow saves, the dialog does not', () => {
    expect(getApprovalAnswer('keep')).toBe('Approve')
  })

  it('kept with the user changes, Flow gets a note in place of its save', () => {
    expect(getApprovalAnswer('keep', true)).toBe(SAVED_IN_DIALOG)
    expect(SAVED_IN_DIALOG).toMatch(/^Do not save/)
  })

  it('Discard denies', () => {
    expect(getApprovalAnswer('discard')).toBe('Deny')
    expect(getApprovalAnswer('discard', true)).toBe('Deny')
  })

  it('the draft proposes the new name and switch, else the row keeps its own', () => {
    const current = { name: 'Lost reason required', enabled: false }
    expect(getProposed(SAVE, current)).toEqual(current)
    expect(
      getProposed(
        { ...SAVE, new_name: ' Lost notes ', enabled: true },
        current,
      ),
    ).toEqual({ name: 'Lost notes', enabled: true })
    // a new script without a name saves as the site's script
    expect(
      getProposed({ doctype: 'CRM Lead' }, { name: '', enabled: true }),
    ).toEqual({ name: '', enabled: true })
  })

  it('a changed name or switch is an edit; spaces around the name are not', () => {
    const proposed = { name: 'Lost notes', enabled: true }
    expect(isEdited(proposed, { name: ' Lost notes ', enabled: true })).toBe(
      false,
    )
    expect(isEdited(proposed, { name: 'Lost notes 2', enabled: true })).toBe(
      true,
    )
    expect(isEdited(proposed, { name: 'Lost notes', enabled: false })).toBe(
      true,
    )
  })
})

describe('Page scripts from the palette: the hand-off', () => {
  it('opens only on a record page of the save doctype, for its Form scripts', () => {
    expect(canOpenInDialog(SAVE, 'CRM Lead')).toBe(true)
    expect(canOpenInDialog({ ...SAVE, view: undefined }, 'CRM Lead')).toBe(true)
    expect(canOpenInDialog(SAVE, 'CRM Deal')).toBe(false)
    expect(canOpenInDialog(SAVE, '')).toBe(false)
    expect(canOpenInDialog({ ...SAVE, view: 'List' }, 'CRM Lead')).toBe(false)
    expect(canOpenInDialog(null, 'CRM Lead')).toBe(false)
  })

  it('the dialog of that doctype takes the save once', () => {
    openInDialog('C-1', SAVE)
    expect(takeSaveToOpen('CRM Deal')).toBeNull()
    expect(takeSaveToOpen('CRM Lead')).toEqual({
      doctype: 'CRM Lead',
      callId: 'C-1',
      save: SAVE,
    })
    expect(takeSaveToOpen('CRM Lead')).toBeNull()
    expect(paletteSaveToOpen.value).toBeNull()
  })

  it('waits while the call is in the batch with no answer', () => {
    const approval = { calls: [{ id: 'C-1' }, { id: 'C-2' }], answers: {} }
    expect(isWaitingOn('C-1', approval)).toBe(true)
    approval.answers['C-1'] = 'Approve'
    expect(isWaitingOn('C-1', approval)).toBe(false)
    expect(isWaitingOn('C-2', approval)).toBe(true)
    expect(isWaitingOn('C-3', approval)).toBe(false)
    expect(isWaitingOn('C-1', null)).toBe(false)
  })
})

describe('Page scripts from the palette: the card button', () => {
  const CALL = {
    id: 'C-1',
    name: 'call_api',
    args: { method: 'crm.api.customize.save_script', args: SAVE },
  }

  async function mount(recordDoctype, onOpen = () => {}) {
    const root = document.createElement('div')
    const app = createApp({
      render: () =>
        h(ApprovalCards, {
          approval: { seq: 1, calls: [CALL], answers: {} },
          answer: async () => {},
          approveAll: async () => {},
          recordDoctype,
          onOpenPageScript: onOpen,
        }),
    })
    app.config.globalProperties.__ = globalThis.__
    app.mount(root)
    await nextTick()
    const labels = [...root.querySelectorAll('button')].map(
      (button) => button.textContent,
    )
    return { root, app, labels }
  }

  it('shows at the end of the row on a record page of that doctype', async () => {
    const opened = vi.fn()
    const { root, app, labels } = await mount('CRM Lead', opened)
    expect(labels).toEqual([
      'Approve',
      'Deny',
      'Ask for changes',
      'Open in Page scripts',
    ])
    root.querySelectorAll('button')[3].click()
    expect(opened).toHaveBeenCalledWith('C-1', SAVE)
    app.unmount()
  })

  it('stays out elsewhere', async () => {
    for (const doctype of ['', 'CRM Deal']) {
      const { app, labels } = await mount(doctype)
      expect(labels).not.toContain('Open in Page scripts')
      app.unmount()
    }
  })
})
