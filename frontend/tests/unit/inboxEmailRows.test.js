// A click on a card in the Inbox pane's Email tab
// (components/Inbox/InboxEmailThread.vue) opens it or folds it back in place:
// every other row stays, "N earlier emails" too, as it does when more emails load.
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
vi.mock('@/components/Inbox/InboxThreadHead.vue', () => ({
  default: defineComponent({
    emits: ['toggle', 'expandAll', 'collapseAll'],
    setup:
      (_, { emit }) =>
      () => [
        h('div', { 'data-expand-all': '', onClick: () => emit('expandAll') }),
        h('div', {
          'data-collapse-all': '',
          onClick: () => emit('collapseAll'),
        }),
        h('div', { 'data-toggle': '', onClick: () => emit('toggle') }),
      ],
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
  shown('section [data-email], section button').map(
    (row) =>
      row.dataset.email || row.textContent.match(/\d+ earlier emails/)[0],
  )
// what is closed stays in the DOM, inert
const shown = (selector) =>
  [...root.querySelectorAll(selector)].filter((row) => !row.closest('[inert]'))
const card = (index) => shown(`[data-email="email-${index}"]`)[0]

async function click(element) {
  element.click()
  await nextTick()
}

const ROWS = ['18 earlier emails', 'email-23']
const keys = (from, to) => emails(from, to).map(({ key }) => key)
const earlierLine = () => shown('section button')[0]

async function loadOlder(from, to) {
  props.older = reactive({ hasMore: true, isLoading: true, fetch: () => {} })
  await nextTick()
  props.emails = [...props.emails, ...emails(from, to)]
  props.older.isLoading = false
  await nextTick()
  await nextTick()
}

describe('InboxEmailThread rows', () => {
  it('opens each card in place, and folds it back', async () => {
    expect(rows()).toEqual(ROWS)
    await click(earlierLine())
    expect(rows()).toEqual(keys(5, 23))
    for (const isFolded of ['false', 'true'])
      for (const index of [21, 22, 5, 14]) {
        await click(card(index))
        expect(card(index).dataset.folded).toBe(isFolded)
        expect(rows()).toEqual(keys(5, 23))
      }
  })

  it('folds the latest back in place', async () => {
    await click(card(23))
    expect(card(23).dataset.folded).toBe('true')
    expect(rows()).toEqual(ROWS)
  })

  it('keeps the rows when a new email arrives, the one the user reads open', async () => {
    props.emails = [...props.emails, email(24)]
    await nextTick()
    expect(rows()).toEqual([...ROWS, 'email-24'])
    for (const index of [23, 24])
      expect(card(index).dataset.folded).toBe('false')
    await click(card(23))
    expect(card(23).dataset.folded).toBe('true')
    expect(rows()).toEqual([...ROWS, 'email-24'])
  })

  it('keeps the latest folded when a new email arrives after the user folded it', async () => {
    await click(card(23))
    props.emails = [...props.emails, email(24)]
    await nextTick()
    expect(card(23).dataset.folded).toBe('true')
    expect(rows()).toEqual([...ROWS, 'email-24'])
  })

  it('keeps an expanded thread expanded when a new email arrives', async () => {
    await click(earlierLine())
    props.emails = [...props.emails, email(24)]
    await nextTick()
    expect(rows()).toEqual(keys(5, 24))
  })

  it('counts a reload with the same emails as no change', async () => {
    props.emails = props.emails.map((one) => ({ ...one }))
    await nextTick()
    // closed, a new email, and opened again: as the thread first opens
    await click(root.querySelector('[data-toggle]'))
    props.emails = [...props.emails, email(24)]
    await nextTick()
    await click(root.querySelector('[data-toggle]'))
    expect(rows()).toEqual(['19 earlier emails', 'email-24'])
  })

  it('moves the rows for a click, not for emails that arrive', async () => {
    const isMoving = () => Boolean(root.querySelector('.is-moving'))
    await click(card(23))
    props.emails = [...props.emails, email(24)]
    await nextTick()
    expect(card(24).closest('.is-moving')).toBeNull()
    expect(isMoving()).toBe(false)
    await click(earlierLine())
    expect(isMoving()).toBe(true)
  })

  it('counts older emails that load in the earlier line', async () => {
    await loadOlder(1, 4)
    expect(rows()).toEqual(['22 earlier emails', 'email-23'])
  })

  it('keeps a row of its own when older emails load above it', async () => {
    props.emails = emails(22, 23)
    await nextTick()
    await loadOlder(1, 21)
    expect(rows()).toEqual(['21 earlier emails', 'email-22', 'email-23'])
  })

  it('shows older emails that load in an expanded thread above the others', async () => {
    await click(earlierLine())
    await click(card(5))
    await loadOlder(1, 4)
    expect(rows()).toEqual(keys(1, 23))
    expect(card(5).dataset.folded).toBe('false')
    // the same rows after the feed reloads
    props.emails = props.emails.map((one) => ({ ...one }))
    await nextTick()
    expect(rows()).toEqual(keys(1, 23))
  })

  it('collapses all to the first look, also after more emails came', async () => {
    await click(root.querySelector('[data-expand-all]'))
    props.emails = [...props.emails, email(24)]
    await nextTick()
    await click(root.querySelector('[data-collapse-all]'))
    expect(rows()).toEqual(['19 earlier emails', 'email-24'])
    expect(card(24).dataset.folded).toBe('false')
  })
})
