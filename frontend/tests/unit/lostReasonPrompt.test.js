import { afterEach, describe, expect, it, vi } from 'vitest'
import { createApp, h } from 'vue'

// Both frames draw their title as text, so the test reads what a person sees.
vi.mock('frappe-ui', async () => {
  const { defineComponent, h } = await import('vue')
  const passthrough = (tag) =>
    defineComponent({
      setup:
        (_, { slots }) =>
        () =>
          h(tag, slots.default?.()),
    })
  return {
    Dialog: defineComponent({
      props: { title: String },
      setup:
        (props, { slots }) =>
        () =>
          h('div', [
            h('h1', props.title),
            slots.default?.(),
            slots.actions?.(),
          ]),
    }),
    Button: defineComponent({
      props: { label: String },
      setup: (props) => () => h('button', props.label),
    }),
    ErrorMessage: () => null,
    FormControl: passthrough('textarea'),
    Textarea: passthrough('textarea'),
  }
})
vi.mock('@/components/SheetDialog.vue', async () => {
  const { defineComponent, h } = await import('vue')
  return {
    default: defineComponent({
      props: { title: String },
      setup:
        (props, { slots }) =>
        () =>
          h('div', [
            h('h1', props.title),
            slots.default?.(),
            slots.actions?.(),
          ]),
    }),
  }
})
vi.mock('@/components/Controls/Link.vue', () => ({ default: () => null }))
vi.mock('@/composables/document', () => ({ createDocument: vi.fn() }))
vi.mock('@/composables/phone', () => ({ providePhonePickers: vi.fn() }))

// LostReasonModal uses these as the app's global components
const frappeUI = await import('frappe-ui')
const { default: LostReasonModal } = await import(
  '@/components/Modals/LostReasonModal.vue'
)
const { default: LostReasonSheet } = await import(
  '@/components/Modals/LostReasonSheet.vue'
)

let app, root

function getWords(component) {
  root = document.createElement('div')
  app = createApp({ render: () => h(component, { modelValue: true }) })
  app.config.globalProperties.__ = (text) => text
  for (const name of ['Button', 'ErrorMessage', 'FormControl']) {
    app.component(name, frappeUI[name])
  }
  app.mount(root)
  const texts = (selector) =>
    [...root.querySelectorAll(selector)].map((node) =>
      node.textContent.replace('*', '').trim(),
    )
  const labels = texts('div, span').filter((text) => /^Lost \w+$/.test(text))
  return {
    title: texts('h1')[0],
    labels: [...new Set(labels)],
    buttons: texts('button').sort(),
  }
}

afterEach(() => app?.unmount())

describe('Lost prompt', () => {
  it('says the same on a desktop dialog and a phone sheet', () => {
    const desktop = getWords(LostReasonModal)
    app.unmount()
    const phone = getWords(LostReasonSheet)

    expect(desktop).toEqual({
      title: 'Why was it lost?',
      labels: ['Lost Reason', 'Lost Notes'],
      buttons: ['Cancel', 'Save'],
    })
    expect(phone).toEqual(desktop)
  })
})
