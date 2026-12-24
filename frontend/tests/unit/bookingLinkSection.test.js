import { afterEach, describe, expect, it, vi } from 'vitest'
import { createApp, h, nextTick, reactive } from 'vue'

const { default: BookingLinkSection } = await import(
  '@/components/Modals/BookingLinkSection.vue'
)
const mounted = []

async function mountSection(state, extra = {}) {
  const booking = reactive({
    state,
    pages:
      state === 'noPages'
        ? []
        : [{ name: 'demo', title: 'Demo', duration: 30 }],
    page: 'demo',
    invite:
      state === 'ready'
        ? { name: 'INV-1', url: 'https://x/book?invite=t' }
        : null,
    error: '',
    recordName: 'Noah Kim',
    guestName: 'Noah',
    expiresOn: 'Mon, 4 Jan',
    sharedBy: '',
    selectPage: vi.fn(),
    copy: vi.fn(),
    markCopied: vi.fn(),
    revoke: vi.fn(),
    ...extra,
  })
  const root = document.createElement('div')
  document.body.appendChild(root)
  const app = createApp({ render: () => h(BookingLinkSection, { booking }) })
  app.config.globalProperties.__ = globalThis.__
  app.mount(root)
  mounted.push(() => {
    app.unmount()
    root.remove()
  })
  await nextTick()
  return { root, booking }
}

const button = (root, label) =>
  [...root.querySelectorAll('button')].find(
    (b) => b.textContent.trim() === label,
  )
const copyButton = (root) =>
  root.querySelector('button[aria-label="Copy link"]')
const moreButton = (root) =>
  root.querySelector('button[aria-label="More link actions"]')

async function openMore(root) {
  const trigger = moreButton(root)
  trigger.dispatchEvent(
    new PointerEvent('pointerdown', { bubbles: true, button: 0 }),
  )
  trigger.click()
  await nextTick()
  await nextTick()
  return [...document.querySelectorAll('[role="menuitem"]')]
}
const note = (root) => root.querySelector('[data-booking-note]')
const noteText = (root) => note(root).textContent.trim()

afterEach(() => mounted.splice(0).forEach((unmount) => unmount()))

describe('BookingLinkSection', () => {
  it('shows the link, who it books onto, and copies it', async () => {
    const { root, booking } = await mountSection('ready')
    expect(root.querySelector('input[readonly]').value).toBe(
      'https://x/book?invite=t',
    )
    expect(noteText(root)).toBe(
      'For Noah Kim · one booking · expires Mon, 4 Jan',
    )
    expect(root.textContent).toContain('Or pick a time yourself')
    expect(root.textContent).toContain('Leave this empty and Noah picks a time')
    copyButton(root).click()
    expect(booking.copy).toHaveBeenCalled()
  })

  it('puts Copy inside the link field', async () => {
    const { root } = await mountSection('ready')
    const field = root.querySelector('input[readonly]').parentElement
    expect(field.contains(copyButton(root))).toBe(true)
  })

  it('offers nothing to revoke for a link that never went out', async () => {
    const { root } = await mountSection('ready')
    expect(moreButton(root).disabled).toBe(true)
  })

  it('says how a shared link went out, and offers to revoke it', async () => {
    for (const [sharedBy, how] of [
      ['Copy', 'Copied'],
      ['Email', 'Emailed'],
    ]) {
      const { root, booking } = await mountSection('ready', { sharedBy })
      const text = `${how} · For Noah Kim · one booking · expires Mon, 4 Jan`
      expect(noteText(root)).toBe(text)
      expect(note(root).title).toBe(text)
      expect(moreButton(root).disabled).toBe(false)
      const items = await openMore(root)
      const revoke = items.find((i) => i.textContent.includes('Revoke link'))
      revoke.click()
      expect(booking.revoke).toHaveBeenCalled()
    }
  })

  it('marks the link shared when the rep copies it from the field', async () => {
    const { root, booking } = await mountSection('ready')
    root
      .querySelector('input[readonly]')
      .dispatchEvent(new Event('copy', { bubbles: true }))
    expect(booking.markCopied).toHaveBeenCalled()
  })

  it('keeps Copy off while the link loads', async () => {
    const { root } = await mountSection('loading')
    expect(copyButton(root).disabled).toBe(true)
    expect(root.textContent).not.toContain('one booking')
  })

  it('asks for an email in place of the link', async () => {
    const { root } = await mountSection('noEmail')
    expect(root.querySelector('input[readonly]').placeholder).toBe(
      'Add an email to Noah Kim first',
    )
    expect(copyButton(root).disabled).toBe(true)
  })

  it('keeps one note line that truncates, whatever the name', async () => {
    const { root } = await mountSection('ready', {
      sharedBy: 'Email',
      recordName: 'Maximilian Alexander Featherstonehaugh-Worthington',
    })
    expect(note(root).classList).toContain('truncate')
  })

  it('offers no link hint without an email or when the link failed', async () => {
    for (const [state, extra] of [
      ['noEmail', {}],
      ['error', { error: 'Server said no' }],
    ]) {
      const { root } = await mountSection(state, extra)
      expect(root.textContent).toContain('Pick a time')
      expect(root.textContent).not.toContain('Or pick a time yourself')
      expect(root.textContent).not.toContain('from the link')
    }
  })

  it('says the rep hosts no page, and only offers to pick a time', async () => {
    const { root } = await mountSection('noPages')
    expect(root.textContent).toContain("You don't host a booking page")
    expect(root.textContent).toContain('Pick a time')
    expect(root.textContent).not.toContain('Or pick a time yourself')
    expect(root.querySelector('input')).toBeNull()
  })
})
