// The email the address names (?email=) in the Inbox pane's Email tab
// (components/Inbox/InboxEmailThread.vue): it opens, out of an "N earlier emails" row
// or a closed thread too. Then what moves, and what stays, as threads open and emails load.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import {
  createApp,
  defineComponent,
  h,
  KeepAlive,
  nextTick,
  reactive,
  ref,
} from 'vue'

// a card: its key and whether it is folded
vi.mock('@/components/Inbox/InboxEmail.vue', () => ({
  default: defineComponent({
    props: { email: Object, folded: Boolean },
    emits: ['open', 'fold'],
    setup:
      (props, { emit }) =>
      () =>
        h(
          'div',
          {
            'data-email': props.email.key,
            'data-folded': String(props.folded),
            onClick: () => emit(props.folded ? 'open' : 'fold'),
          },
          h('span', { 'data-email-head': '', tabindex: 0 }),
        ),
  }),
}))
// the thread's head: its subject and whether it is open
vi.mock('@/components/Inbox/InboxThreadHead.vue', () => ({
  default: defineComponent({
    props: { subject: String, open: Boolean, canReply: Boolean },
    emits: ['toggle'],
    setup:
      (props, { emit }) =>
      () =>
        h('div', {
          'data-thread': props.subject,
          'data-open': String(props.open),
          'data-can-reply': String(props.canReply),
          onClick: () => emit('toggle'),
        }),
  }),
}))
vi.mock('@/composables/phone', () => ({ isPhone: { value: false } }))

const { default: InboxEmailThread } = await import(
  '@/components/Inbox/InboxEmailThread.vue'
)

// six emails on one subject: the latest open, the five before it in one row
const emails = Array.from({ length: 6 }, (_, index) => ({
  key: `email:COMM-${index}`,
  timestamp: `2026-12-2${index} 10:00:00`,
  data: { name: `COMM-${index}`, subject: 'Pricing' },
}))

let app, root
function mount(linkedEmail, rows = emails, older = null) {
  const props = reactive({
    emails: rows,
    linkedEmail,
    user: 'me@example.com',
    older,
  })
  root = document.createElement('div')
  document.body.append(root)
  app = createApp(
    defineComponent({ setup: () => () => h(InboxEmailThread, props) }),
  )
  app.config.globalProperties.__ = globalThis.__
  app.mount(root)
  return props
}

const demo = {
  key: 'email:DEMO-0',
  timestamp: '2026-12-19 10:00:00',
  data: { name: 'DEMO-0', subject: 'Demo' },
}
const thread = (subject) => root.querySelector(`[data-thread="${subject}"]`)
// what is closed stays in the DOM, inert
const shown = (selector) =>
  [...root.querySelectorAll(selector)].filter((row) => !row.closest('[inert]'))
const card = (name) => shown(`[data-email="email:${name}"]`)[0] || null

async function settle() {
  for (let i = 0; i < 4; i++) await nextTick()
}

afterEach(() => {
  app?.unmount()
  root?.remove()
})

describe('InboxEmailThread linked email', () => {
  it('folds the older emails into one row with no link', async () => {
    mount('')
    await settle()
    expect(card('COMM-2')).toBeNull()
    expect(card('COMM-5').dataset.folded).toBe('false')
  })

  it('opens the linked email, the others before it one row each', async () => {
    mount('COMM-2')
    await settle()
    expect(card('COMM-1').dataset.folded).toBe('true')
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

  it('opens the closed thread the linked email is in', async () => {
    mount('DEMO-0', [demo, ...emails])
    await settle()
    expect(thread('Demo').dataset.open).toBe('true')
    expect(card('DEMO-0').dataset.folded).toBe('false')
  })
})

describe('InboxEmailThread threads', () => {
  it('opens only the thread with the latest email', async () => {
    mount('', [demo, ...emails])
    await settle()
    expect(thread('Demo').dataset.open).toBe('false')
    expect(card('DEMO-0')).toBeNull()
    expect(thread('Pricing').dataset.open).toBe('true')
    thread('Demo').click()
    await settle()
    expect(card('DEMO-0').dataset.folded).toBe('false')
  })

  it('can reply only on a record, not to an Unmatched sender', async () => {
    const props = mount('')
    expect(thread('Pricing').dataset.canReply).toBe('false')
    props.record = { doctype: 'CRM Lead', name: 'LEAD-1' }
    await settle()
    expect(thread('Pricing').dataset.canReply).toBe('true')
  })

  it('keeps the open thread open when a newer email comes in another', async () => {
    const props = mount('', [demo, ...emails])
    await settle()
    const reply = { ...demo, key: 'email:DEMO-1', timestamp: '2026-12-30' }
    props.emails = [demo, ...emails, reply]
    await settle()
    expect(thread('Pricing').dataset.open).toBe('true')
    expect(card('DEMO-1').dataset.folded).toBe('false')
  })

  it('opens a closed thread on its new email, the ones before in one line', async () => {
    const demos = [0, 1, 2].map((i) => ({
      key: `email:DEMO-${i}`,
      timestamp: `2026-12-1${i} 10:00:00`,
      data: { name: `DEMO-${i}`, subject: 'Demo' },
    }))
    const props = mount('', [...demos, ...emails])
    await settle()
    expect(thread('Demo').dataset.open).toBe('false')
    const reply = { ...demo, key: 'email:DEMO-3', timestamp: '2026-12-30' }
    props.emails = [...demos, ...emails, reply]
    await settle()
    const section = thread('Demo').closest('section')
    expect(
      shown('[data-email], button')
        .filter((row) => section.contains(row))
        .map((row) => row.dataset.email || row.textContent.trim()),
    ).toEqual([expect.stringContaining('3 earlier emails'), 'email:DEMO-3'])
  })

  it('moves the focus to the first earlier email when they show', async () => {
    mount('')
    await settle()
    const line = shown('section button')[0]
    expect(line.getAttribute('aria-expanded')).toBe('false')
    line.focus()
    line.click()
    await settle()
    expect(document.activeElement).toBe(
      card('COMM-0').querySelector('[data-email-head]'),
    )
  })
})

describe('InboxEmailThread scrolling', () => {
  // a layout for jsdom: every row, thread head and line is 40px, one under another
  const ROW = 40
  let viewport
  beforeEach(() => {
    vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(
      function () {
        if (!viewport?.contains(this) || this === viewport)
          return { top: 0, bottom: 400 }
        const rows = [
          ...viewport.querySelectorAll('[data-email], [data-thread], button'),
        ].filter((row) => !row.closest('[inert]'))
        const own = rows.filter((row) => row === this || this.contains(row))
        const top = rows.indexOf(own[0]) * ROW - viewport.scrollTop
        return { top, bottom: top + own.length * ROW }
      },
    )
  })
  afterEach(() => {
    vi.restoreAllMocks()
    viewport = null
  })

  const old = (name, subject, day) => ({
    key: `email:${name}`,
    timestamp: `2026-11-${day} 10:00:00`,
    data: { name, subject },
  })
  async function mountOlder(rows) {
    const older = reactive({
      hasMore: true,
      isLoading: false,
      fetch: vi.fn(() => (older.isLoading = true)),
    })
    const props = mount('', rows, older)
    await settle()
    viewport = root.querySelector('[data-reka-scroll-area-viewport]')
    return { props, older }
  }
  function scrollTo(top, height) {
    Object.defineProperty(viewport, 'scrollHeight', {
      value: height,
      configurable: true,
    })
    viewport.scrollTop = top
    viewport.dispatchEvent(new Event('scroll'))
  }
  const top = (element) => element.getBoundingClientRect().top

  it('keeps the emails in place when older ones join the thread above them', async () => {
    const { props, older } = await mountOlder(emails.slice(4))
    scrollTo(200, 1000)
    scrollTo(60, 1000)
    expect(older.fetch).toHaveBeenCalledOnce()
    await settle()
    const before = top(card('COMM-5'))
    props.emails = [
      ...['a', 'b', 'c'].map((name, i) => old(name, name, `0${i + 1}`)),
      old('d', 'Pricing', '04'),
      ...emails.slice(4),
    ]
    older.isLoading = false
    await settle()
    expect(card('d').dataset.folded).toBe('true')
    expect(top(card('COMM-5'))).toBe(before)
  })

  it('keeps the threads in place when all are closed', async () => {
    const { props, older } = await mountOlder(emails)
    scrollTo(200, 1000)
    scrollTo(20, 1000)
    thread('Pricing').click()
    await settle()
    const before = top(thread('Pricing'))
    props.emails = [old('a', 'a', '01'), old('b', 'b', '02'), ...emails]
    older.isLoading = false
    await settle()
    expect(top(thread('Pricing'))).toBe(before)
  })

  it('loads nothing when the view moves up because the list got shorter', async () => {
    const { older } = await mountOlder(emails)
    scrollTo(500, 1000)
    scrollTo(10, 410)
    expect(older.fetch).not.toHaveBeenCalled()
    scrollTo(5, 410)
    expect(older.fetch).toHaveBeenCalledOnce()
  })
  it('loads nothing when a closing thread moves the view to the end of the list', async () => {
    const { older } = await mountOlder(emails)
    Object.defineProperty(viewport, 'clientHeight', { value: 400 })
    // the last frames of the transition: the rounded height is the same
    scrollTo(11, 410)
    scrollTo(10.4, 410)
    scrollTo(9.6, 410)
    expect(older.fetch).not.toHaveBeenCalled()
    scrollTo(5, 410)
    expect(older.fetch).toHaveBeenCalledOnce()
  })

  it('keeps the thread in place when a closed one above it gets an email', async () => {
    const { props } = await mountOlder([demo, ...emails])
    scrollTo(60, 1000)
    const before = top(card('COMM-5'))
    const reply = { ...demo, key: 'email:DEMO-1', timestamp: '2026-12-30' }
    props.emails = [demo, ...emails, reply]
    await settle()
    expect(shown('[data-thread]').map((row) => row.dataset.thread)).toEqual([
      'Pricing',
      'Demo',
    ])
    expect(top(card('COMM-5'))).toBe(before)
  })

  it('keeps the emails in place when older ones come in two responses', async () => {
    const { props, older } = await mountOlder(emails)
    scrollTo(200, 1000)
    scrollTo(60, 1000)
    const before = top(card('COMM-5'))
    const rows = [old('a', 'a', '01'), old('b', 'b', '02'), ...emails]
    for (const count of [1, 0]) {
      props.emails = rows.slice(count)
      await settle()
      expect(top(card('COMM-5'))).toBe(before)
    }
    older.isLoading = false
    older.hasMore = false
    await settle()
    expect(top(card('COMM-5'))).toBe(before)
  })

  it('stays at the top, on the oldest, after a click on "Older emails"', async () => {
    const { props, older } = await mountOlder(emails)
    scrollTo(0, 1000)
    shown('button')
      .find((button) => button.textContent.includes('Older emails'))
      .click()
    expect(older.fetch).toHaveBeenCalledOnce()
    props.emails = [old('a', 'a', '01'), ...emails]
    older.isLoading = false
    await settle()
    expect(viewport.scrollTop).toBe(0)
  })

  it('shows the last thread after a tab switch when the user closed it, and loads nothing', async () => {
    const isShown = ref(true)
    const older = reactive({ hasMore: true, isLoading: false, fetch: vi.fn() })
    root = document.createElement('div')
    document.body.append(root)
    app = createApp(() =>
      h(KeepAlive, () =>
        isShown.value
          ? h(InboxEmailThread, {
              emails: [demo, ...emails],
              user: 'me@example.com',
              older,
            })
          : h('p'),
      ),
    )
    app.config.globalProperties.__ = globalThis.__
    app.mount(root)
    await settle()
    viewport = root.querySelector('[data-reka-scroll-area-viewport]')
    thread('Pricing').click()
    await settle()
    scrollTo(300, 1000)
    isShown.value = false
    await settle()
    // a detached viewport loses its place
    viewport.scrollTop = 0
    isShown.value = true
    await settle()
    expect(top(thread('Pricing'))).toBe(16)
    scrollTo(viewport.scrollTop + 5, 1000)
    expect(older.fetch).not.toHaveBeenCalled()
  })
})
