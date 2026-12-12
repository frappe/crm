import { effectScope } from 'vue'
import {
  SEQUENCE_TIMEOUT,
  addShortcut,
  handleKeydown,
} from '@/utils/shortcutEngine'
import { SHORTCUTS, isAltGraph, matchesShortcut } from '@/utils/shortcuts'
import { useKeyboardShortcuts } from '@/composables/useKeyboardShortcuts'
import { GO_TO_WAIT, findGoToRow, getGoToLetters } from '@/utils/goTo'

const state = vi.hoisted(() => ({ phone: false, dialog: false }))

vi.mock('@/composables/phone', () => ({
  isPhone: {
    get value() {
      return state.phone
    },
  },
}))
vi.mock('@/utils/dialogs', () => ({ isDialogOpen: () => state.dialog }))

const removers = []
function bind(binding) {
  const action = vi.fn()
  removers.push(addShortcut({ action, ...binding }))
  return action
}

// a keydown as the browser sends it, from `target`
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

// a keydown with its AltGraph state set (happy-dom ties it to altKey); AltGr
// as Windows reports it holds Ctrl and Alt too
function modifierEvent(key, init, altGraph = false) {
  return {
    key,
    ...init,
    getModifierState: (name) => name === 'AltGraph' && altGraph,
    target: document.body,
    defaultPrevented: false,
    preventDefault() {
      this.defaultPrevented = true
    },
  }
}

function altGraphEvent(key) {
  return modifierEvent(key, { ctrlKey: true, altKey: true }, true)
}

beforeEach(() => {
  state.phone = false
  state.dialog = false
  document.body.innerHTML = ''
})
afterEach(() => {
  removers.splice(0).forEach((remove) => remove())
  vi.useRealTimers()
})

describe('a bare key', () => {
  it('runs outside a field and prevents the browser default', () => {
    const action = bind({ shortcut: SHORTCUTS.create })
    expect(press('c').defaultPrevented).toBe(true)
    expect(action).toHaveBeenCalledOnce()
  })

  it('never runs while typing, but does from a checkbox', () => {
    document.body.innerHTML = `
      <input id="input" /><textarea id="area"></textarea>
      <select id="select"></select>
      <div contenteditable="true"><p id="editor">a</p></div>
      <input id="box" type="checkbox" />`
    const action = bind({ shortcut: SHORTCUTS.create })
    for (const id of ['input', 'area', 'select', 'editor']) {
      press('c', {}, document.getElementById(id))
    }
    expect(action).not.toHaveBeenCalled()
    press('c', {}, document.getElementById('box'))
    expect(action).toHaveBeenCalledOnce()
  })

  it('never runs under a dialog, a menu or a popover', () => {
    const action = bind({ shortcut: SHORTCUTS.create })
    for (const role of ['dialog', 'alertdialog', 'menu']) {
      document.body.innerHTML = `<div role="${role}"></div>`
      press('c')
    }
    document.body.innerHTML = ''
    state.dialog = true
    press('c')
    expect(action).not.toHaveBeenCalled()
  })

  it('never runs with ⌘, Ctrl or Alt held', () => {
    const action = bind({ shortcut: SHORTCUTS.create })
    for (const modifier of ['metaKey', 'ctrlKey', 'altKey']) {
      handleKeydown(modifierEvent('c', { [modifier]: true }))
    }
    expect(action).not.toHaveBeenCalled()
  })

  it('keeps only ⌘ / Ctrl combos on a phone', () => {
    vi.useFakeTimers()
    const action = bind({ shortcut: SHORTCUTS.create })
    const save = bind({ shortcut: SHORTCUTS.save, whileTyping: true })
    const go = vi.fn()
    bind({ shortcut: SHORTCUTS.goTo, then: () => go })
    state.phone = true
    expect(press('c').defaultPrevented).toBe(false)
    press('g')
    press('l')
    expect(action).not.toHaveBeenCalled()
    expect(go).not.toHaveBeenCalled()
    document.body.innerHTML = '<input id="input" />'
    press('s', { ctrlKey: true }, document.getElementById('input'))
    expect(save).toHaveBeenCalledOnce()
  })

  it('leaves a key a component already took', () => {
    const action = bind({ shortcut: SHORTCUTS.create })
    document.body.innerHTML = '<div id="own"></div>'
    const own = document.getElementById('own')
    own.addEventListener('keydown', (event) => event.preventDefault())
    press('c', {}, own)
    expect(action).not.toHaveBeenCalled()
  })
})

describe('a ⌘ / Ctrl combo', () => {
  it('runs in a field only where it says so', () => {
    document.body.innerHTML = '<input id="input" />'
    const input = document.getElementById('input')
    const inField = bind({ shortcut: SHORTCUTS.save, whileTyping: true })
    const outside = bind({ shortcut: SHORTCUTS.newEvent })
    press('s', { metaKey: true }, input)
    press('e', { ctrlKey: true }, input)
    expect(inField).toHaveBeenCalledOnce()
    expect(outside).not.toHaveBeenCalled()
    press('e', { ctrlKey: true })
    expect(outside).toHaveBeenCalledOnce()
  })

  it("keeps out of a CRM dialog unless it says so, and ignores menus' roles", () => {
    const newEvent = bind({ shortcut: SHORTCUTS.newEvent })
    const search = bind({ shortcut: SHORTCUTS.openSearch, inDialog: true })
    state.dialog = true
    press('e', { ctrlKey: true })
    press('k', { ctrlKey: true })
    expect(newEvent).not.toHaveBeenCalled()
    expect(search).toHaveBeenCalledOnce()
    state.dialog = false
    document.body.innerHTML = '<div role="dialog"></div>'
    press('e', { ctrlKey: true })
    expect(newEvent).toHaveBeenCalledOnce()
  })

  it("keeps a list's or a record's combo out of every overlay, unless it works while typing", () => {
    const remove = bind({ shortcut: SHORTCUTS.deleteSelection })
    const save = bind({ shortcut: SHORTCUTS.save, whileTyping: true })
    document.body.innerHTML = '<div role="menu"></div>'
    press('Backspace', { metaKey: true })
    press('s', { metaKey: true })
    expect(remove).not.toHaveBeenCalled()
    expect(save).toHaveBeenCalledOnce()
    document.body.innerHTML = ''
    press('Delete', { ctrlKey: true })
    expect(remove).toHaveBeenCalledOnce()
  })
})

describe('a symbol key', () => {
  it('matches the typed character, with or without Shift', () => {
    const action = bind({ shortcut: SHORTCUTS.searchList })
    press('/')
    press('/', { shiftKey: true })
    expect(action).toHaveBeenCalledTimes(2)
  })

  it('takes AltGr, which Windows reports as Ctrl+Alt', () => {
    const action = bind({ shortcut: SHORTCUTS.toggleSidebar })
    const event = altGraphEvent('[')
    handleKeydown(event)
    expect(action).toHaveBeenCalledOnce()
    expect(event.defaultPrevented).toBe(true)
    handleKeydown(modifierEvent('[', { ctrlKey: true }))
    handleKeydown(modifierEvent('[', { altKey: true }))
    handleKeydown(modifierEvent('[', { ctrlKey: true, altKey: true }))
    expect(action).toHaveBeenCalledOnce()
  })

  it("takes a Mac's Option as AltGr, never with ⌘", () => {
    const option = { key: '[', altKey: true }
    expect(isAltGraph(option, true)).toBe(true)
    expect(isAltGraph(option, false)).toBe(false)
    expect(isAltGraph({ ...option, metaKey: true }, true)).toBe(false)
    expect(matchesShortcut(option, SHORTCUTS.toggleSidebar)).toBe(false)
  })

  it('keeps a letter strict about AltGr', () => {
    expect(matchesShortcut(altGraphEvent('c'), SHORTCUTS.create)).toBe(false)
  })
})

describe('bindings on one key', () => {
  it('runs the last live one, and a fallback only when no other takes it', () => {
    const fallback = bind({ shortcut: SHORTCUTS.create, fallback: true })
    const page = bind({ shortcut: SHORTCUTS.create })
    let hasSelection = false
    const selection = bind({
      shortcut: SHORTCUTS.create,
      enabled: () => hasSelection,
    })
    press('c')
    expect(page).toHaveBeenCalledOnce()
    hasSelection = true
    press('c')
    expect(selection).toHaveBeenCalledOnce()
    removers.splice(1).forEach((remove) => remove())
    press('c')
    expect(fallback).toHaveBeenCalledOnce()
  })

  it('stop when their scope ends', () => {
    const scope = effectScope()
    const action = vi.fn()
    scope.run(() =>
      useKeyboardShortcuts({ shortcuts: [{ keys: 'x', action }] }),
    )
    press('x')
    scope.stop()
    press('x')
    expect(action).toHaveBeenCalledOnce()
  })

  it('keep the bare-key rule through useKeyboardShortcuts', () => {
    const scope = effectScope()
    const action = vi.fn()
    scope.run(() =>
      useKeyboardShortcuts({
        shortcuts: [{ match: (event) => event.key === '?', action }],
      }),
    )
    document.body.innerHTML = '<input id="input" /><div role="menu"></div>'
    press('?', {}, document.getElementById('input'))
    press('?')
    expect(action).not.toHaveBeenCalled()
    scope.stop()
  })
})

describe('G then a letter', () => {
  function bindGoTo() {
    const onWait = vi.fn()
    const go = vi.fn()
    bind({
      shortcut: SHORTCUTS.goTo,
      wait: GO_TO_WAIT,
      onWait,
      then: (event) => (event.key === 'l' ? go : null),
    })
    return { onWait, go }
  }

  it('goes at once when the letter comes quickly', () => {
    vi.useFakeTimers()
    const { onWait, go } = bindGoTo()
    press('g')
    vi.advanceTimersByTime(GO_TO_WAIT - 50)
    expect(press('l').defaultPrevented).toBe(true)
    expect(go).toHaveBeenCalledOnce()
    vi.advanceTimersByTime(SEQUENCE_TIMEOUT)
    expect(onWait).not.toHaveBeenCalled()
  })

  it('opens Go to after the wait, and still takes the letter until the timeout', () => {
    vi.useFakeTimers()
    const { onWait, go } = bindGoTo()
    press('g')
    vi.advanceTimersByTime(GO_TO_WAIT)
    expect(onWait).toHaveBeenCalledOnce()
    press('Shift')
    press('l')
    expect(go).toHaveBeenCalledOnce()
  })

  it('drops the sequence after the timeout', () => {
    vi.useFakeTimers()
    const { go } = bindGoTo()
    press('g')
    vi.advanceTimersByTime(SEQUENCE_TIMEOUT)
    press('l')
    expect(go).not.toHaveBeenCalled()
  })

  it('leaves the second key to a field, and another key to its own binding', () => {
    vi.useFakeTimers()
    const { go } = bindGoTo()
    const create = bind({ shortcut: SHORTCUTS.create })
    document.body.innerHTML = '<input id="input" />'
    press('g')
    press('l', {}, document.getElementById('input'))
    expect(go).not.toHaveBeenCalled()
    press('g')
    press('c')
    expect(create).toHaveBeenCalledOnce()
  })
})

describe('Go to letters', () => {
  it("gives each page its own letter, else its label's first free one", () => {
    const rows = [
      { title: 'Notifications', goTo: 'I' },
      { title: 'Home', goTo: 'H' },
      { title: 'Dashboard' },
      { title: 'Leads', goTo: 'L' },
      { title: 'Deals', goTo: 'D' },
      { title: 'Contacts', goTo: 'C' },
      { title: 'Calendar' },
      { title: 'Call Logs' },
      { title: 'Settings', goTo: 'S' },
    ]
    expect(getGoToLetters(rows)).toEqual([
      'i',
      'h',
      'a',
      'l',
      'd',
      'c',
      'e',
      'o',
      's',
    ])
  })

  it('lets an earlier row keep a letter two rows name', () => {
    const rows = [
      { title: 'Invoices', goTo: 'L' },
      { title: 'Leads', goTo: 'L' },
    ]
    expect(getGoToLetters(rows)).toEqual(['l', 'e'])
  })

  it('leaves a row with no free letter without one', () => {
    const rows = [{ title: 'Ab' }, { title: 'Ba' }, { title: '12' }]
    expect(getGoToLetters(rows)).toEqual(['a', 'b', null])
  })

  it('finds the row by its letter, in either case', () => {
    const rows = [
      { title: 'Leads', letter: 'l' },
      { title: 'None', letter: null },
    ]
    expect(findGoToRow(rows, 'L').title).toBe('Leads')
    expect(findGoToRow(rows, 'x')).toBeNull()
  })
})
