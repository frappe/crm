import { describe, it, expect, vi } from 'vitest'
import { isReactive } from 'vue'
import {
  closeComponentDialog,
  componentDialogs,
  showComponentDialog,
} from '@/utils/componentDialogs'

describe('showComponentDialog', () => {
  it('opens a component with its props, and drops it after it closes', () => {
    vi.useFakeTimers()
    const Sheet = { name: 'Sheet' }
    const onSave = vi.fn()
    showComponentDialog(Sheet, { doctype: 'CRM Lead', onSave })
    const [dialog] = componentDialogs.value

    expect(dialog).toMatchObject({ open: true, props: { onSave } })
    expect(isReactive(dialog.component)).toBe(false)

    closeComponentDialog(dialog)
    expect(dialog.open).toBe(false)
    // its leave transition still plays
    expect(componentDialogs.value).toHaveLength(1)
    vi.runAllTimers()
    expect(componentDialogs.value).toHaveLength(0)
    vi.useRealTimers()
  })
})
