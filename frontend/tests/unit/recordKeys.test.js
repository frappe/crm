import { effectScope } from 'vue'
import { useRecordKeys } from '@/composables/recordKeys'
import { getPanelQuickActions, getRecordTabs } from '@/utils/recordPage'
import { SHORTCUTS } from '@/utils/shortcuts'
import { addShortcut } from '@/utils/shortcutEngine'
import { getPrimaryButton, getTopDialog } from '@/composables/dialogSubmitKey'

vi.mock('@/composables/phone', () => ({ isPhone: { value: false } }))
vi.mock('@/utils/dialogs', () => ({ isDialogOpen: () => false }))

function press(key, init = {}, target = document.body) {
  const event = new KeyboardEvent('keydown', {
    key,
    bubbles: true,
    cancelable: true,
    ...init,
  })
  target.dispatchEvent(event)
  return event
}

const control = (isOn = true) => ({ isOn: vi.fn(() => isOn), run: vi.fn() })

let scope
let page
function setup(overrides = {}) {
  page = {
    isActive: () => true,
    tabs: () => [
      { value: 'activity' },
      { value: 'emails' },
      { value: 'details' },
    ],
    openTab: vi.fn(),
    assign: control(),
    assignToMe: control(),
    status: control(),
    actions: () => [
      { key: 'comment', shortcut: SHORTCUTS.comment },
      { key: 'print' },
    ],
    runAction: vi.fn(),
    remove: control(),
    back: control(),
    ...overrides,
  }
  scope = effectScope()
  scope.run(() => useRecordKeys(page))
}

beforeEach(() => {
  document.body.innerHTML = '<input id="field" />'
})
afterEach(() => scope?.stop())

const field = () => document.getElementById('field')

describe('record keys', () => {
  it('1 to 9 open that tab, in the order shown; ⌘1 stays the browser’s', () => {
    setup()
    press('2')
    expect(page.openTab).toHaveBeenCalledWith({ value: 'emails' })
    press('9')
    press('1', { metaKey: true })
    expect(page.openTab).toHaveBeenCalledOnce()
  })

  it('A, I and S run only where the record has them', () => {
    setup({ status: control(false) })
    press('a')
    press('i')
    press('s')
    expect(page.assign.run).toHaveBeenCalledOnce()
    expect(page.assignToMe.run).toHaveBeenCalledOnce()
    expect(page.status.run).not.toHaveBeenCalled()
  })

  it('a quick action runs by the key it declares; an absent one does nothing', () => {
    setup()
    press('m')
    expect(page.runAction).toHaveBeenCalledWith(
      expect.objectContaining({ key: 'comment' }),
    )
    press('l')
    expect(page.runAction).toHaveBeenCalledOnce()
  })

  it('⌘⌫ deletes outside a field; in a field it stays the browser’s', () => {
    setup()
    expect(
      press('Backspace', { metaKey: true }, field()).defaultPrevented,
    ).toBe(false)
    expect(page.remove.run).not.toHaveBeenCalled()
    press('Backspace', { ctrlKey: true })
    expect(page.remove.run).toHaveBeenCalledOnce()
  })

  it('Esc goes back only with nothing open and nothing unsaved', () => {
    setup({ back: control(false) })
    press('Escape')
    expect(page.back.run).not.toHaveBeenCalled()
    scope.stop()
    setup()
    press('Escape', {}, field())
    document.body.innerHTML += '<div role="menu"></div>'
    press('Escape')
    expect(page.back.run).not.toHaveBeenCalled()
    document.body.innerHTML = ''
    press('Escape')
    expect(page.back.run).toHaveBeenCalledOnce()
  })

  it('stay off while the page is not active (loading, arranged)', () => {
    setup({ isActive: () => false })
    for (const key of ['1', 'a', 'm', 'Escape']) press(key)
    expect(page.openTab).not.toHaveBeenCalled()
    expect(page.assign.run).not.toHaveBeenCalled()
    expect(page.runAction).not.toHaveBeenCalled()
    expect(page.back.run).not.toHaveBeenCalled()
  })
})

describe('the record dialog', () => {
  const removers = []
  afterEach(() => removers.splice(0).forEach((remove) => remove()))

  function dialogBinding() {
    document.body.innerHTML = `
      <div role="dialog" id="record"><div id="body"><input id="title" /></div></div>`
    const action = vi.fn()
    removers.push(
      addShortcut({
        shortcut: SHORTCUTS.deleteRecord,
        within: () => document.getElementById('body'),
        action,
      }),
    )
    return action
  }

  it('takes its own record keys while it is the only overlay', () => {
    const action = dialogBinding()
    press('Backspace', { metaKey: true })
    expect(action).toHaveBeenCalledOnce()
  })

  it('not from one of its fields', () => {
    const action = dialogBinding()
    press('Backspace', { metaKey: true }, document.getElementById('title'))
    expect(action).not.toHaveBeenCalled()
  })

  it('not with a confirm or a menu opened over it', () => {
    const action = dialogBinding()
    document.body.insertAdjacentHTML(
      'beforeend',
      '<div role="alertdialog"></div>',
    )
    press('Backspace', { metaKey: true })
    expect(action).not.toHaveBeenCalled()
  })

  it('leaves the page under it without keys', () => {
    dialogBinding()
    const page = vi.fn()
    removers.push(addShortcut({ shortcut: SHORTCUTS.comment, action: page }))
    press('m')
    expect(page).not.toHaveBeenCalled()
  })
})

describe('declared keys', () => {
  it('quick actions name their keys where they are defined', () => {
    const actions = getPanelQuickActions({
      canEmail: true,
      canAttach: true,
      canTask: true,
      canNote: true,
    })
    const keys = Object.fromEntries(
      actions.map((action) => [action.key, action.shortcut?.key]),
    )
    expect(keys).toMatchObject({
      email: 'e',
      comment: 'm',
      attach: 'u',
      task: 't',
      note: 'n',
      copyLink: undefined,
    })
  })

  it('Log a call has L only where its tab can add one', () => {
    const callsAction = (can) =>
      getRecordTabs({
        meta: { fields: [] },
        activities: [{ type: 'call' }],
        can,
      }).find((tab) => tab.value === 'calls')?.action
    expect(callsAction({ calling: true, logCall: true }).shortcut.key).toBe('l')
    expect(callsAction({ calling: false, logCall: true })).toBeUndefined()
  })
})

describe('⌘↵ in a dialog', () => {
  const SOLID = 'text-ink-base bg-surface-gray-10'

  it('presses the one solid button of the dialog on top', () => {
    document.body.innerHTML = `
      <div role="dialog"><button class="${SOLID}" id="under"></button></div>
      <div role="alertdialog">
        <button class="bg-surface-gray-2">Cancel</button>
        <button class="text-ink-base bg-surface-gray-10" id="top">Save</button>
      </div>`
    expect(getPrimaryButton(getTopDialog()).id).toBe('top')
  })

  it('presses none when the button is off or there are two', () => {
    document.body.innerHTML = `
      <div role="dialog"><button class="${SOLID}" disabled></button></div>`
    expect(getPrimaryButton(getTopDialog())).toBeNull()
    document.body.innerHTML = `
      <div role="dialog"><button class="${SOLID}"></button><button class="${SOLID}"></button></div>`
    expect(getPrimaryButton(getTopDialog())).toBeNull()
  })

  it('never presses a red (destructive) button', () => {
    const red = 'bg-surface-red-7 hover:bg-surface-red-8'
    document.body.innerHTML = `
      <div role="alertdialog"><button id="delete" class="${red}"></button></div>`
    expect(getPrimaryButton(getTopDialog())).toBeNull()
    document.body.innerHTML = `
      <div role="dialog"><button class="${red}"></button><button id="save" class="${SOLID}"></button></div>`
    expect(getPrimaryButton(getTopDialog()).id).toBe('save')
  })

  it('a `last` binding runs only when no other listener took the key', async () => {
    const action = vi.fn()
    const remove = addShortcut({
      shortcut: SHORTCUTS.submitDialog,
      whileTyping: true,
      last: true,
      action,
    })
    const own = (event) => event.preventDefault()
    window.addEventListener('keydown', own)
    press('Enter', { metaKey: true })
    window.removeEventListener('keydown', own)
    const free = press('Enter', { metaKey: true })
    expect(free.defaultPrevented).toBe(false)
    await new Promise((resolve) => setTimeout(resolve))
    expect(action).toHaveBeenCalledOnce()
    remove()
  })
})
