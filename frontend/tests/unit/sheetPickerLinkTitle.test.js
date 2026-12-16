// A Link SheetPicker shows its value's record title (a user's full name), not the record ID,
// and an extra option such as @me by its own label.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createApp, h, nextTick } from 'vue'

const { call } = vi.hoisted(() => ({ call: vi.fn() }))

vi.mock('frappe-ui', async () => {
  const { defineComponent } = await import('vue')
  return {
    call,
    createResource: vi.fn(),
    frappeRequest: vi.fn(),
    TextInput: defineComponent({ render: () => null }),
    BottomSheet: defineComponent({ render: () => null }),
  }
})
vi.mock('@/composables/phone', () => ({ useBackClose: vi.fn() }))

const { default: SheetPicker } = await import(
  '@/components/Controls/SheetPicker.vue'
)

let app, root

beforeEach(() => {
  call.mockReset()
  root = document.createElement('div')
  document.body.appendChild(root)
})

afterEach(() => {
  app?.unmount()
  root.remove()
})

async function shown(props) {
  app = createApp({ render: () => h(SheetPicker, props) })
  app.mount(root)
  await vi.waitFor(() => expect(call.mock.results.length).toBeGreaterThan(0))
  await call.mock.results[0].value
  await nextTick()
  return root.querySelector('button').textContent.trim()
}

describe('SheetPicker on a Link', () => {
  it('shows the record title, not its ID', async () => {
    call.mockResolvedValue('Emma Clarke')
    expect(await shown({ doctype: 'User', modelValue: '0pmdi2mojv' })).toBe(
      'Emma Clarke',
    )
    expect(call).toHaveBeenCalledWith('frappe.desk.search.get_link_title', {
      doctype: 'User',
      docname: '0pmdi2mojv',
    })
  })

  it('shows an extra option by its label, without a lookup', async () => {
    app = createApp({
      render: () =>
        h(SheetPicker, {
          doctype: 'User',
          modelValue: '@me',
          extraOptions: [{ label: '@me', value: '@me' }],
        }),
    })
    app.mount(root)
    await nextTick()
    expect(root.querySelector('button').textContent.trim()).toBe('@me')
    expect(call).not.toHaveBeenCalled()
  })
})
