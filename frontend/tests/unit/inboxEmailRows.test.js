// A click on a card in the Inbox pane's Email tab
// (components/Inbox/InboxEmailThread.vue) opens it or folds it back in place:
// every other row stays, "N more" too, as it does when more emails load.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createApp, defineComponent, h, nextTick, reactive } from 'vue'

// a card: a click opens a folded one and folds an open one back
vi.mock('@/components/Inbox/InboxEmail.vue', () => ({
  default: defineComponent({
    props: { email: Object, folded: Boolean },
    emits: ['open', 'fold'],
    setup:
      (props, { emit }) =>
      () =>
        h('div', {
          'data-email': props.email.key,
          'data-folded': String(props.folded),
          onClick: () => emit(props.folded ? 'open' : 'fold'),
        }),
  }),
}))
vi.mock('@/composables/phone', () => ({ isPhone: { value: false } }))

const { default: InboxEmailThread } = await import(
  '@/components/Inbox/InboxEmailThread.vue'
)

const email = (index) => ({
  key: `email-${index}`,
  timestamp: `2026-12-01 ${String(index).padStart(2, '0')}:00:00`,
  data: { name: `COMM-${index}`, subject: 'Pricing' },
})
const emails = (from, to) =>
  Array.from({ length: to - from + 1 }, (_, i) => email(from + i))

let app, root, props
beforeEach(() => {
  // one subject: 18 folded emails and the latest, open
  props = reactive({ emails: emails(5, 23), user: 'me@example.com' })
  root = document.createElement('div')
  document.body.append(root)
  app = createApp(
    defineComponent({ setup: () => () => h(InboxEmailThread, props) }),
  )
  app.config.globalProperties.__ = globalThis.__
  app.mount(root)
})

afterEach(() => {
  app.unmount()
  root.remove()
})

const rows = () =>
  [...root.querySelectorAll('section [data-email], section button')].map(
    (row) => row.dataset.email || row.textContent.trim(),
  )
const card = (index) => root.querySelector(`[data-email="email-${index}"]`)

async function click(element) {
  element.click()
  await nextTick()
}

const ROWS = ['email-5', '15 more', 'email-21', 'email-22', 'email-23']

describe('InboxEmailThread rows', () => {
  it('opens each card in place', async () => {
    expect(rows()).toEqual(ROWS)
    for (const index of [21, 22, 5]) {
      await click(card(index))
      expect(card(index).dataset.folded).toBe('false')
      expect(rows()).toEqual(ROWS)
    }
  })

  it('folds each card back in place, the latest too', async () => {
    await click(card(21))
    for (const index of [23, 21]) {
      await click(card(index))
      expect(card(index).dataset.folded).toBe('true')
      expect(rows()).toEqual(ROWS)
    }
  })

  it('keeps the rows when a new email arrives', async () => {
    props.emails = [...props.emails, email(24)]
    await nextTick()
    expect(rows()).toEqual([...ROWS, 'email-24'])
  })

  it('keeps an expanded "N more" expanded when a new email arrives', async () => {
    await click(root.querySelector('section button'))
    props.emails = [...props.emails, email(24)]
    await nextTick()
    expect(rows()).toEqual(emails(5, 24).map(({ key }) => key))
  })

  it('keeps the rows when older emails load above them', async () => {
    props.older = reactive({ hasMore: true, isLoading: false, fetch: () => {} })
    await nextTick()
    await click(
      [...root.querySelectorAll('button')].find((button) =>
        button.textContent.includes('Older emails'),
      ),
    )
    props.older.isLoading = true
    await nextTick()
    props.emails = [...props.emails, ...emails(1, 4)]
    props.older.isLoading = false
    await nextTick()
    await nextTick()
    expect(rows()).toEqual([
      'email-1',
      'email-2',
      'email-3',
      'email-4',
      ...ROWS,
    ])
  })
})
