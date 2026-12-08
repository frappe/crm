// The phone's quick-actions bar: one line per action, so a long label has a short one.
import { afterEach, describe, expect, it, vi } from 'vitest'
import { createApp, h, nextTick } from 'vue'

vi.mock('frappe-ui', () => ({
  FileUploader: {
    setup:
      (_, { slots }) =>
      () =>
        h('div', slots.default?.({ openFileSelector() {}, uploading: false })),
  },
  useCall: () => ({ data: null }),
  toast: { warning: vi.fn(), error: vi.fn() },
}))
vi.mock('@/components/DropdownSheet.vue', () => ({
  default: {
    setup:
      (_, { slots }) =>
      () =>
        h('div', slots.default?.()),
  },
}))

const { default: QuickActionsPhone } = await import(
  '@/components/GenericRecord/phone/QuickActionsPhone.vue'
)

let app

afterEach(() => {
  app?.unmount()
  document.body.innerHTML = ''
})

describe('QuickActionsPhone', () => {
  it("shows an action's shortLabel on the bar, else its label", async () => {
    const root = document.createElement('div')
    document.body.appendChild(root)
    app = createApp({
      render: () =>
        h(QuickActionsPhone, {
          doctype: 'CRM Lead',
          name: 'LEAD-1',
          title: 'Ada',
          actions: [
            { key: 'details', label: 'Details', icon: 'lucide-file-text' },
            {
              key: 'scheduleEvent',
              label: 'Schedule event',
              shortLabel: 'Schedule',
              icon: 'lucide-calendar-plus',
            },
          ],
        }),
    })
    app.config.globalProperties.__ = (text) => text
    app.mount(root)
    await nextTick()
    const labels = [...root.querySelectorAll('button')].map((button) =>
      button.textContent.trim(),
    )
    expect(labels).toContain('Details')
    expect(labels).toContain('Schedule')
    expect(labels).not.toContain('Schedule event')
  })
})
