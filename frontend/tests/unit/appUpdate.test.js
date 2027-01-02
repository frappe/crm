import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { toast } from 'frappe-ui'
import { watchForAppUpdate } from '@/composables/appUpdate'

const TITLE = 'CRM has been updated'

function makeSocket() {
  const handlers = {}
  return {
    on: (event, handler) => (handlers[event] = handler),
    emit: (event) => handlers[event]?.(),
  }
}

function watch(options = {}) {
  const socket = makeSocket()
  const fetchVersion = vi.fn(async () => '2')
  watchForAppUpdate(socket, {
    title: TITLE,
    bootVersion: '1',
    fetchVersion,
    ...options,
  })
  return { socket, fetchVersion }
}

const flush = () => new Promise((resolve) => setTimeout(resolve))

async function reconnect(socket) {
  socket.emit('connect')
  await flush()
}

async function failImport() {
  window.dispatchEvent(new Event('vite:preloadError'))
  await flush()
}

describe('watchForAppUpdate', () => {
  let listeners

  beforeEach(() => {
    vi.stubEnv('DEV', false)
    // the window outlives a test, so its listeners are removed after each one
    listeners = []
    const add = window.addEventListener.bind(window)
    vi.spyOn(window, 'addEventListener').mockImplementation((...args) => {
      listeners.push(args)
      add(...args)
    })
  })

  afterEach(() => {
    listeners.forEach((args) => window.removeEventListener(...args))
    toast.getToasts().forEach(({ id }) => toast.dismiss(id))
    vi.unstubAllEnvs()
    vi.restoreAllMocks()
  })

  it('shows one toast that stays, however often the site is updated', () => {
    const { socket } = watch()
    socket.emit('version-update')
    socket.emit('version-update')

    const toasts = toast.getToasts()
    expect(toasts).toHaveLength(1)
    expect(toasts[0].duration).toBe(Infinity)
    expect(toasts[0].title().props.innerHTML).toBe(TITLE)
    expect(toasts[0].action.label).toBe('Reload')
  })

  it('reloads the page from the toast', () => {
    const reload = vi
      .spyOn(window.location, 'reload')
      .mockImplementation(() => {})
    const { socket } = watch()
    socket.emit('version-update')
    toast.getToasts()[0].action.onClick()
    expect(reload).toHaveBeenCalledOnce()
  })

  it('fetches nothing on the first connect', async () => {
    const { socket, fetchVersion } = watch()
    await reconnect(socket)
    expect(fetchVersion).not.toHaveBeenCalled()
    expect(toast.getToasts()).toHaveLength(0)
  })

  it('shows the toast when the version changed by a reconnect', async () => {
    const { socket, fetchVersion } = watch()
    await reconnect(socket)
    await reconnect(socket)
    expect(fetchVersion).toHaveBeenCalledOnce()
    expect(toast.getToasts()).toHaveLength(1)
  })

  it('keeps a closed toast closed until the next build', async () => {
    let version = '2'
    const { socket } = watch({ fetchVersion: async () => version })
    await reconnect(socket)
    await reconnect(socket)
    toast.dismiss(toast.getToasts()[0].id)

    await reconnect(socket)
    expect(toast.getToasts()).toHaveLength(0)

    version = '3'
    await reconnect(socket)
    expect(toast.getToasts()).toHaveLength(1)
  })

  it('keeps a closed toast closed when an earlier reconnect answers late', async () => {
    const answers = []
    const fetchVersion = () => new Promise((resolve) => answers.push(resolve))
    const { socket } = watch({ fetchVersion })
    await reconnect(socket)
    await reconnect(socket)
    await reconnect(socket)

    answers[1]('2')
    await flush()
    toast.dismiss(toast.getToasts()[0].id)

    answers[0]('2')
    await flush()
    expect(toast.getToasts()).toHaveLength(0)
  })

  it.each([
    ['the version is the same', { fetchVersion: async () => '1' }],
    ['the site has no version', { fetchVersion: async () => null }],
    ['the boot had no version', { bootVersion: null }],
    ['the request fails', { fetchVersion: () => Promise.reject(new Error()) }],
  ])('shows nothing after a reconnect when %s', async (_, options) => {
    const { socket } = watch(options)
    await reconnect(socket)
    await reconnect(socket)
    expect(toast.getToasts()).toHaveLength(0)
  })

  it('shows the toast when an import fails after an update', async () => {
    watch()
    await failImport()
    expect(toast.getToasts()).toHaveLength(1)
  })

  it('shows a closed toast again when another import fails', async () => {
    watch()
    await failImport()
    toast.dismiss(toast.getToasts()[0].id)

    await failImport()
    expect(toast.getToasts()).toHaveLength(1)
  })

  it.each([
    ['the version is the same', { fetchVersion: async () => '1' }],
    ['the boot had no version', { bootVersion: null }],
    ['the request fails', { fetchVersion: () => Promise.reject(new Error()) }],
  ])('shows nothing after a failed import when %s', async (_, options) => {
    watch(options)
    await failImport()
    expect(toast.getToasts()).toHaveLength(0)
  })

  it('does nothing on the vite dev server', async () => {
    vi.stubEnv('DEV', true)
    const { socket, fetchVersion } = watch()
    socket.emit('version-update')
    await reconnect(socket)
    await reconnect(socket)
    await failImport()
    expect(fetchVersion).not.toHaveBeenCalled()
    expect(toast.getToasts()).toHaveLength(0)
  })
})
