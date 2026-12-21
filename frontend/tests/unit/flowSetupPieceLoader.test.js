import { afterEach, describe, expect, it, vi } from 'vitest'
import { createApp, h, nextTick } from 'vue'

vi.mock('frappe-ui', () => ({
  Skeleton: { render: () => h('i', { class: 'skeleton' }) },
  Button: {
    inheritAttrs: false,
    setup:
      (_, { attrs }) =>
      () =>
        h('button', { onClick: attrs.onClick }, attrs.label),
  },
}))

const { definePiece } = await import('@/components/FlowSetup/pieceLoader')

const Loaded = { render: () => h('p', 'The piece') }
const settle = () => new Promise((resolve) => setTimeout(resolve, 0))

function deferred() {
  let resolve, reject
  const promise = new Promise((done, fail) => {
    resolve = done
    reject = fail
  })
  return { promise, resolve, reject }
}

describe('a piece while its chunk loads', () => {
  let app
  let root
  const reload = vi.fn()

  function mountPiece(piece) {
    root = document.createElement('div')
    app = createApp(piece)
    app.config.globalProperties.__ = __
    app.mount(root)
  }

  afterEach(() => {
    app?.unmount()
    vi.unstubAllGlobals()
    reload.mockReset()
  })

  it('holds the piece first frame with a skeleton, then shows the piece', async () => {
    const chunk = deferred()
    mountPiece(definePiece(() => chunk.promise, { height: 134 }))
    await nextTick()
    const loading = root.querySelector('[role="status"]')
    expect(loading.style.height).toBe('134px')
    expect(root.querySelectorAll('.skeleton')).toHaveLength(2 + 1)
    chunk.resolve({ __esModule: true, default: Loaded })
    await settle()
    expect(root.textContent).toBe('The piece')
  })

  it('says it could not load, and Try again loads it', async () => {
    const loader = vi
      .fn()
      .mockRejectedValueOnce(new TypeError('Failed to fetch module'))
      .mockResolvedValueOnce({ __esModule: true, default: Loaded })
    mountPiece(definePiece(loader))
    await settle()
    expect(root.textContent).toContain("Couldn't load this step.")
    root.querySelector('button').click()
    await settle()
    await settle()
    expect(loader).toHaveBeenCalledTimes(2)
    expect(root.textContent).toBe('The piece')
  })

  it('reloads the page when the chunk fails again and the site answers', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(() => Promise.resolve({ ok: true })),
    )
    vi.stubGlobal('location', { reload })
    const loader = vi.fn(() => Promise.reject(new TypeError('Failed')))
    mountPiece(definePiece(loader))
    await settle()
    root.querySelector('button').click()
    await settle()
    await settle()
    expect(reload).toHaveBeenCalledOnce()
    // the skeleton stays while the page reloads
    expect(root.querySelector('[role="status"]')).not.toBeNull()
  })

  it('keeps the line when the site is down', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(() => Promise.reject(new TypeError('down'))),
    )
    vi.stubGlobal('location', { reload })
    const loader = vi.fn(() => Promise.reject(new TypeError('Failed')))
    mountPiece(definePiece(loader))
    await settle()
    root.querySelector('button').click()
    await settle()
    await settle()
    expect(reload).not.toHaveBeenCalled()
    expect(root.textContent).toContain("Couldn't load this step.")
  })
})
