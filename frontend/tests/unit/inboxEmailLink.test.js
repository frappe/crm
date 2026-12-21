// The email the address names (?email=) in the Inbox pane's Email tab
// (components/Inbox/InboxEmailThread.vue): it opens, out of an "N more" too.
import { afterEach, describe, expect, it, vi } from 'vitest'
import { createApp, defineComponent, h, nextTick, reactive } from 'vue'

// a card: its key and whether it is folded
vi.mock('@/components/Inbox/InboxEmail.vue', () => ({
  default: defineComponent({
    props: { email: Object, folded: Boolean },
    setup: (props) => () =>
      h('div', {
        'data-email': props.email.key,
        'data-folded': String(props.folded),
      }),
  }),
}))
vi.mock('@/composables/phone', () => ({ isPhone: { value: false } }))

const { default: InboxEmailThread } = await import(
  '@/components/Inbox/InboxEmailThread.vue'
)

// six emails on one subject: the latest open, five folded, three of them behind "N more"
const emails = Array.from({ length: 6 }, (_, index) => ({
  key: `email:COMM-${index}`,
  timestamp: `2026-12-2${index} 10:00:00`,
  data: { name: `COMM-${index}`, subject: 'Pricing' },
}))

let app, root
function mount(linkedEmail) {
  const props = reactive({ emails, linkedEmail, user: 'me@example.com' })
  root = document.createElement('div')
  document.body.append(root)
  app = createApp(
    defineComponent({ setup: () => () => h(InboxEmailThread, props) }),
  )
  app.config.globalProperties.__ = globalThis.__
  app.mount(root)
  return props
}

const card = (name) => root.querySelector(`[data-email="email:${name}"]`)

async function settle() {
  for (let i = 0; i < 4; i++) await nextTick()
}

afterEach(() => {
  app?.unmount()
  root?.remove()
})

describe('InboxEmailThread linked email', () => {
  it('folds an older email behind "N more" with no link', async () => {
    mount('')
    await settle()
    expect(card('COMM-2')).toBeNull()
    expect(card('COMM-5').dataset.folded).toBe('false')
  })

  it('opens the linked email, out of "N more"', async () => {
    mount('COMM-2')
    await settle()
    expect(card('COMM-2').dataset.folded).toBe('false')
    expect(card('COMM-5').dataset.folded).toBe('false')
  })

  it('opens the linked email once it loads', async () => {
    const props = mount('COMM-9')
    await settle()
    props.emails = [
      ...emails,
      {
        key: 'email:COMM-9',
        timestamp: '2026-12-19 10:00:00',
        data: { name: 'COMM-9', subject: 'Pricing' },
      },
    ]
    await settle()
    expect(card('COMM-9').dataset.folded).toBe('false')
  })

  it('leaves the thread as it is for an email not loaded', async () => {
    mount('COMM-OLD')
    await settle()
    expect(card('COMM-2')).toBeNull()
    expect(card('COMM-5').dataset.folded).toBe('false')
  })
})
