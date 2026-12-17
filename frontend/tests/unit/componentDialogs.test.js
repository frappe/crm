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

  it("opens a sheet by its own model, and keeps the sheet's update handler", async () => {
    const { createApp, defineComponent, h, nextTick } = await import('vue')
    const { default: ComponentDialogs } = await import(
      '@/components/Modals/ComponentDialogs.vue'
    )
    const closed = vi.fn()
    const Sheet = defineComponent({
      props: { open: Boolean },
      emits: ['update:open'],
      setup:
        (props, { emit }) =>
        () =>
          h('button', {
            'data-open': props.open,
            onClick: () => emit('update:open', false),
          }),
    })
    showComponentDialog(Sheet, { 'onUpdate:open': closed }, { model: 'open' })
    const root = document.createElement('div')
    const app = createApp(ComponentDialogs)
    app.mount(root)
    const button = root.querySelector('button')
    expect(button.dataset.open).toBe('true')
    button.click()
    await nextTick()
    expect(closed).toHaveBeenCalledWith(false)
    expect(componentDialogs.value.at(-1).open).toBe(false)
    app.unmount()
  })
})
