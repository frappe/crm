import { describe, expect, it } from 'vitest'
import { SHORTCUTS, getShortcutKeys, matchesShortcut } from '@/utils/shortcuts'
import {
  shortcutRows,
  shortcutsCommand,
} from '@/components/CommandPalette/shortcutsList'

describe('the ? shortcut', () => {
  const key = (fields) => ({ key: '?', ...fields })

  it('matches ? with or without Shift, and no other modifier', () => {
    expect(
      matchesShortcut(key({ shiftKey: true }), SHORTCUTS.showShortcuts),
    ).toBe(true)
    expect(matchesShortcut(key({}), SHORTCUTS.showShortcuts)).toBe(true)
    expect(
      matchesShortcut(key({ ctrlKey: true }), SHORTCUTS.showShortcuts),
    ).toBe(false)
    expect(
      matchesShortcut(key({ altKey: true }), SHORTCUTS.showShortcuts),
    ).toBe(false)
    expect(matchesShortcut({ key: '/' }, SHORTCUTS.showShortcuts)).toBe(false)
  })

  it('shows as one key', () => {
    expect(getShortcutKeys(SHORTCUTS.showShortcuts, true)).toEqual(['?'])
    expect(getShortcutKeys(SHORTCUTS.showShortcuts, false)).toEqual(['?'])
  })

  it('is on the Keyboard shortcuts row and in its list', () => {
    expect(shortcutsCommand({ phone: false }).shortcut).toBe(
      SHORTCUTS.showShortcuts,
    )
    expect(shortcutsCommand({ phone: true })).toBe(null)
    const row = shortcutRows([], false).find(
      (item) => item.title === 'Show keyboard shortcuts',
    )
    expect(row.keys).toEqual(['?'])
  })
})
