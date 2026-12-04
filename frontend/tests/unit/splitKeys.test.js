import { getAdjacentRow, getSplitKeyAction } from '@/utils/splitKeys'
import { getFullPageRoute, getPhoneSplitRedirect } from '@/utils/splitView'
import { describe, expect, it } from 'vitest'

function keyEvent(key, { target = document.body, ...modifiers } = {}) {
  return { key, target, ...modifiers }
}

function element(html) {
  const host = document.createElement('div')
  host.innerHTML = html
  return host.firstElementChild
}

describe('getAdjacentRow', () => {
  const names = ['a', 'b', 'c']

  it('moves to the next and the previous row', () => {
    expect(getAdjacentRow(names, 'b', 1)).toBe('c')
    expect(getAdjacentRow(names, 'b', -1)).toBe('a')
  })

  it('stops at both ends', () => {
    expect(getAdjacentRow(names, 'c', 1)).toBeNull()
    expect(getAdjacentRow(names, 'a', -1)).toBeNull()
  })

  it('opens the first row from nothing, on the way down only', () => {
    expect(getAdjacentRow(names, '', 1)).toBe('a')
    expect(getAdjacentRow(names, '', -1)).toBeNull()
  })

  it('does not move from a record that is not in the loaded rows', () => {
    expect(getAdjacentRow(names, 'z', 1)).toBeNull()
    expect(getAdjacentRow(names, 'z', -1)).toBeNull()
  })

  it('does nothing in an empty list', () => {
    expect(getAdjacentRow([], '', 1)).toBeNull()
  })
})

describe('getSplitKeyAction', () => {
  it('maps the arrows to the next and the previous row', () => {
    expect(getSplitKeyAction(keyEvent('ArrowDown'))).toBe('next')
    expect(getSplitKeyAction(keyEvent('ArrowUp'))).toBe('previous')
  })

  it('leaves modified arrows to the browser', () => {
    expect(
      getSplitKeyAction(keyEvent('ArrowDown', { metaKey: true })),
    ).toBeNull()
    expect(
      getSplitKeyAction(keyEvent('ArrowUp', { shiftKey: true })),
    ).toBeNull()
    expect(getSplitKeyAction(keyEvent('ArrowUp', { altKey: true }))).toBeNull()
  })

  it('opens the full page on Cmd+Enter on a Mac and Ctrl+Enter elsewhere', () => {
    const cmd = keyEvent('Enter', { metaKey: true })
    const ctrl = keyEvent('Enter', { ctrlKey: true })
    expect(getSplitKeyAction(cmd, { isMac: true })).toBe('fullPage')
    expect(getSplitKeyAction(ctrl, { isMac: true })).toBeNull()
    expect(getSplitKeyAction(ctrl, { isMac: false })).toBe('fullPage')
    expect(getSplitKeyAction(cmd, { isMac: false })).toBeNull()
    expect(getSplitKeyAction(keyEvent('Enter'))).toBeNull()
  })

  it('ignores keys while typing', () => {
    for (const html of [
      '<input />',
      '<textarea></textarea>',
      '<div contenteditable="true"><p></p></div>',
    ]) {
      const target = element(html)
      expect(getSplitKeyAction(keyEvent('ArrowDown', { target }))).toBeNull()
      expect(
        getSplitKeyAction(keyEvent('Enter', { target, metaKey: true }), {
          isMac: true,
        }),
      ).toBeNull()
    }
  })

  it('ignores keys a focused control uses itself', () => {
    for (const html of [
      '<button role="combobox"></button>',
      '<div role="listbox"><div role="option"></div></div>',
      '<div role="radiogroup"><button role="radio"></button></div>',
    ]) {
      const target = element(html).querySelector('[role]') || element(html)
      expect(getSplitKeyAction(keyEvent('ArrowDown', { target }))).toBeNull()
    }
  })

  it('ignores keys under a dialog, a menu or a popover', () => {
    const event = keyEvent('ArrowDown')
    expect(getSplitKeyAction(event, { overlayOpen: true })).toBeNull()
  })

  it('ignores a key something else handled', () => {
    const event = keyEvent('ArrowDown', { defaultPrevented: true })
    expect(getSplitKeyAction(event)).toBeNull()
  })
})

describe('getFullPageRoute', () => {
  it('links to the record page, keeping the view and the tab', () => {
    const route = {
      params: { viewType: 'split', recordId: 'L1' },
      query: { view: 'V1' },
      hash: '#data',
    }
    expect(getFullPageRoute('CRM Lead', 'L1', route)).toEqual({
      name: 'Lead',
      params: { leadId: 'L1' },
      query: { view: 'V1', viewType: 'split' },
      hash: '#data',
    })
    expect(getFullPageRoute('CRM Deal', 'D1', route).name).toBe('Deal')
  })
})

describe('getPhoneSplitRedirect', () => {
  const to = (params, extra = {}) => ({
    name: 'Leads',
    params: { viewType: 'split', ...params },
    query: {},
    hash: '',
    ...extra,
  })

  it('leaves a desktop alone', () => {
    expect(getPhoneSplitRedirect(to({}), 'CRM Lead', false)).toBeNull()
  })

  it('leaves other views alone', () => {
    const list = to({ viewType: 'list' })
    expect(getPhoneSplitRedirect(list, 'CRM Lead', true)).toBeNull()
  })

  it('shows the list on a phone, keeping the saved view', () => {
    const route = to({ recordId: '' }, { query: { view: 'V1' } })
    expect(getPhoneSplitRedirect(route, 'CRM Lead', true)).toEqual({
      name: 'Leads',
      params: { viewType: 'list', recordId: '' },
      query: { view: 'V1' },
      replace: true,
    })
  })

  it('opens the record page on a phone when a record is open', () => {
    const route = to({ recordId: 'L1' }, { hash: '#data' })
    expect(getPhoneSplitRedirect(route, 'CRM Lead', true)).toEqual({
      name: 'Lead',
      params: { leadId: 'L1' },
      query: { viewType: 'split' },
      hash: '#data',
      replace: true,
    })
  })
})
