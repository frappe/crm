import { describe, it, expect, vi } from 'vitest'
import { createApp, h, nextTick } from 'vue'
import DurationInput from '@/components/Controls/DurationInput.vue'

function mountDuration(value) {
  const onChange = vi.fn()
  const root = document.createElement('div')
  document.body.appendChild(root)
  const app = createApp({ render: () => h(DurationInput, { value, onChange }) })
  app.mount(root)
  return { onChange, input: root.querySelector('input'), app, root }
}

async function settle() {
  for (let tick = 0; tick < 5; tick++) await nextTick()
}

async function edit(input, text) {
  input.focus()
  await settle()
  input.value = text
  input.dispatchEvent(new Event('input'))
  await settle()
}

describe('DurationInput', () => {
  it('reverts the edit on Escape without emitting change', async () => {
    const { onChange, input, app, root } = mountDuration(3600)
    await edit(input, '2h')

    input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }))
    await settle()

    expect(onChange).not.toHaveBeenCalled()
    app.unmount()
    root.remove()
  })

  it('commits the edit on Enter', async () => {
    const { onChange, input, app, root } = mountDuration(3600)
    await edit(input, '2h')

    input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter' }))
    await settle()

    expect(onChange).toHaveBeenCalledWith(7200)
    app.unmount()
    root.remove()
  })
})
