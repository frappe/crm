import { afterEach, describe, expect, it, vi } from 'vitest'
import { createApp, defineComponent, h, nextTick, ref } from 'vue'

const host = vi.hoisted(() => ({ booking: null, attendees: null }))

vi.mock('@/components/SheetDialog.vue', async () => {
  const { defineComponent, h } = await import('vue')
  return {
    default: defineComponent({
      setup:
        (_, { slots }) =>
        () =>
          h('div', [slots.title?.(), slots.default?.(), slots.actions?.()]),
    }),
  }
})
vi.mock('@/components/Calendar/Attendee.vue', () => ({
  default: {
    props: ['modelValue'],
    setup(props) {
      return () => {
        host.attendees = props.modelValue
        return null
      }
    },
  },
}))
vi.mock('frappe-ui', async (importOriginal) => {
  const { h } = await import('vue')
  return {
    ...(await importOriginal()),
    DatePicker: {
      emits: ['update:modelValue'],
      setup:
        (_, { emit }) =>
        () =>
          h(
            'button',
            { onClick: () => emit('update:modelValue', '2026-12-23') },
            'Pick date',
          ),
    },
  }
})
for (const file of ['Calendar/EventNotifications.vue', 'RichTextField.vue']) {
  vi.doMock(`@/components/${file}`, () => ({
    default: { render: () => null },
  }))
}
vi.mock('@/components/Modals/BookingLinkSection.vue', () => ({
  default: { render: () => null },
}))
vi.mock('@/stores/global', () => ({
  globalStore: () => ({ $dialog: vi.fn() }),
}))
vi.mock('@/composables/event', async (importOriginal) => ({
  ...(await importOriginal()),
  getCrmEvent: () => Promise.resolve({}),
  useEvent: () => ({
    eventsResource: {
      insert: { submit: vi.fn(), loading: false },
      setValue: { submit: vi.fn(), loading: false },
      reload: vi.fn(),
    },
  }),
}))
vi.mock('@/composables/bookingInvite', async (importOriginal) => ({
  ...(await importOriginal()),
  useBookingInvite: () => host.booking,
}))

const { reactive } = await import('vue')
window.sysdefaults = { ...window.sysdefaults, date_format: 'dd-mm-yyyy' }
const mounted = []

const { default: EventModal } = await import(
  '@/components/Modals/EventModal.vue'
)
const { Button, FormControl, TextInput } = await import('frappe-ui')

async function mountModal(props) {
  host.booking = reactive({
    state: 'ready',
    recordName: 'Noah Kim',
    sendEmail: vi.fn(() => Promise.resolve()),
  })
  const root = document.createElement('div')
  document.body.appendChild(root)
  const show = ref(true)
  const emailOpened = vi.fn()
  const app = createApp(
    defineComponent({
      setup: () => () =>
        h(EventModal, {
          modelValue: show.value,
          'onUpdate:modelValue': (value) => (show.value = value),
          onEmailOpened: emailOpened,
          ...props,
        }),
    }),
  )
  app.config.globalProperties.__ = globalThis.__
  // the app registers these globally
  app.component('Button', Button)
  app.component('FormControl', FormControl)
  app.component('TextInput', TextInput)
  app.mount(root)
  mounted.push(() => {
    app.unmount()
    root.remove()
  })
  await nextTick()
  return { root, show, emailOpened }
}

const fromLead = {
  doctype: 'CRM Lead',
  docname: 'LEAD-1',
  record: { name: 'LEAD-1', lead_name: 'Noah Kim', email: 'noah@example.com' },
}

const buttonLabels = (root) =>
  [...root.querySelectorAll('button')].map((b) => b.textContent.trim())

afterEach(() => mounted.splice(0).forEach((unmount) => unmount()))

describe('EventModal from a lead', () => {
  it('offers the booking link first, with no date and no other field', async () => {
    const { root } = await mountModal(fromLead)
    expect(root.textContent).toContain('Schedule with Noah Kim')
    expect(buttonLabels(root)).toContain('Send link in an email')
    expect(buttonLabels(root)).not.toContain('Cancel')
    expect(root.textContent).not.toContain('Attendees')
  })

  it("starts Attendees with the record's email, linked to the lead, once a time is picked", async () => {
    const { root } = await mountModal(fromLead)
    ;[...root.querySelectorAll('button')]
      .find((b) => b.textContent.includes('Pick date'))
      .click()
    await nextTick()
    expect(root.textContent).toContain('Attendees')
    expect(host.attendees).toEqual([
      {
        email: 'noah@example.com',
        reference_doctype: 'CRM Lead',
        reference_docname: 'LEAD-1',
      },
    ])
  })

  it('sends the link, closes, and asks the page for Activity', async () => {
    const { root, show, emailOpened } = await mountModal(fromLead)
    const send = [...root.querySelectorAll('button')].find((b) =>
      b.textContent.includes('Send link in an email'),
    )
    send.click()
    await vi.waitFor(() => expect(emailOpened).toHaveBeenCalled())
    expect(host.booking.sendEmail).toHaveBeenCalled()
    expect(show.value).toBe(false)
  })
})

describe('EventModal elsewhere', () => {
  it('keeps the plain form when editing an event of the lead', async () => {
    const { root } = await mountModal({
      ...fromLead,
      event: {
        name: 'EV-1',
        subject: 'Call',
        starts_on: '2026-12-22 10:00:00',
      },
    })
    expect(root.textContent).not.toContain('Schedule with')
    expect(root.textContent).toContain('Attendees')
  })

  it('keeps the plain form from the Calendar page', async () => {
    const { root } = await mountModal({})
    expect(root.textContent).toContain('Create an Event')
    expect(buttonLabels(root)).toContain('Cancel')
  })
})
