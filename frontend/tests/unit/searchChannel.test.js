import { createSearchChannel } from '@/components/CommandPalette/searchChannel'

// a fetch whose answers the test hands out one by one
function deferredFetch() {
  const calls = []
  const fetch = vi.fn(
    (query) =>
      new Promise((resolve, reject) => calls.push({ query, resolve, reject })),
  )
  return { fetch, calls }
}

const flush = () => new Promise((resolve) => setTimeout(resolve))

function channelWith(fetch, options = {}) {
  return createSearchChannel({
    fetch,
    accepts: (query) => query.length >= 2,
    ...options,
  })
}

describe('createSearchChannel', () => {
  it('sends the first text at once and never two requests together', async () => {
    const { fetch, calls } = deferredFetch()
    const channel = channelWith(fetch)
    channel.search('sh')
    channel.search('sha')
    channel.search('shar')
    expect(fetch).toHaveBeenCalledTimes(1)
    expect(calls[0].query).toBe('sh')

    calls[0].resolve(['sh rows'])
    await flush()
    // the earlier answer is kept, then the latest text goes next
    expect(channel.best('shar')).toEqual({ query: 'sh', answer: ['sh rows'] })
    expect(channel.isPending('shar')).toBe(true)
    expect(fetch).toHaveBeenCalledTimes(2)
    expect(calls[1].query).toBe('shar')

    calls[1].resolve(['shar rows'])
    await flush()
    expect(channel.best('shar').query).toBe('shar')
    expect(channel.isPending('shar')).toBe(false)
    expect(fetch).toHaveBeenCalledTimes(2)
  })

  it('answers a cached text with no request', async () => {
    const { fetch, calls } = deferredFetch()
    const channel = channelWith(fetch)
    channel.search('sharma')
    calls[0].resolve(['rows'])
    await flush()
    channel.search('other')
    calls[1].resolve([])
    await flush()

    channel.search('sharma')
    expect(fetch).toHaveBeenCalledTimes(2)
    expect(channel.best('sharma').answer).toEqual(['rows'])
  })

  it('falls back to the longest cached text the query extends', async () => {
    const { fetch, calls } = deferredFetch()
    const channel = channelWith(fetch)
    for (const [index, query] of ['sh', 'shar'].entries()) {
      channel.search(query)
      calls[index].resolve([query])
      await flush()
    }
    expect(channel.best('sharma')).toEqual({ query: 'shar', answer: ['shar'] })
    // after a backspace, a longer text's answer is a subset that still matches
    expect(channel.best('sha')).toEqual({ query: 'sh', answer: ['sh'] })
    expect(channel.best('xy')).toBeNull()
  })

  it('uses a longer cached text when no shorter one fits', async () => {
    const { fetch, calls } = deferredFetch()
    const channel = channelWith(fetch)
    channel.search('sharma')
    calls[0].resolve(['sharma'])
    await flush()
    expect(channel.best('shar').query).toBe('sharma')
  })

  it('applies nothing after it is cleared', async () => {
    const { fetch, calls } = deferredFetch()
    const channel = channelWith(fetch)
    channel.search('sharma')
    channel.clear()
    calls[0].resolve(['late'])
    await flush()
    expect(channel.best('sharma')).toBeNull()
    // the dropped answer sends nothing more
    expect(fetch).toHaveBeenCalledTimes(1)
  })

  it('waits for the earlier request after a reopen, then sends the new text', async () => {
    const { fetch, calls } = deferredFetch()
    const channel = channelWith(fetch)
    channel.search('old')
    channel.clear()
    channel.search('new')
    expect(fetch).toHaveBeenCalledTimes(1)
    calls[0].resolve(['old'])
    await flush()
    expect(calls[1].query).toBe('new')
  })

  it('keeps one answer across a clear and asks for it again', async () => {
    const { fetch, calls } = deferredFetch()
    const channel = createSearchChannel({ fetch, accepts: () => true })
    channel.search('')
    calls[0].resolve({ recent: ['a'] })
    await flush()
    channel.search('ab')
    calls[1].resolve({ recent: [] })
    await flush()
    channel.clear('')

    channel.revalidate('')
    expect(channel.best('').answer).toEqual({ recent: ['a'] })
    expect(channel.best('ab')).toBeNull()
    expect(fetch).toHaveBeenCalledTimes(3)
    calls[2].resolve({ recent: ['b'] })
    await flush()
    expect(channel.best('').answer).toEqual({ recent: ['b'] })
  })

  it('stops after a failure until the text is typed again', async () => {
    const { fetch, calls } = deferredFetch()
    const onError = vi.fn()
    const channel = channelWith(fetch, { onError })
    channel.search('sharma')
    calls[0].reject(new Error('down'))
    await flush()
    expect(onError).toHaveBeenCalledTimes(1)
    expect(channel.hasFailed('sharma')).toBe(true)
    expect(channel.isPending('sharma')).toBe(false)
    expect(fetch).toHaveBeenCalledTimes(1)

    channel.search('sharma')
    expect(fetch).toHaveBeenCalledTimes(2)
  })

  it('waits for typing to pause when given a delay', async () => {
    vi.useFakeTimers()
    try {
      const fetch = vi.fn(async (query) => [query])
      const channel = channelWith(fetch, { delay: 250 })
      channel.search('sha')
      vi.advanceTimersByTime(200)
      channel.search('shar')
      vi.advanceTimersByTime(200)
      expect(fetch).not.toHaveBeenCalled()
      vi.advanceTimersByTime(50)
      expect(fetch).toHaveBeenCalledExactlyOnceWith('shar')
    } finally {
      vi.useRealTimers()
    }
  })

  it('sends nothing for a text it does not accept', () => {
    const fetch = vi.fn()
    const channel = channelWith(fetch)
    channel.search('s')
    expect(fetch).not.toHaveBeenCalled()
    expect(channel.isPending('s')).toBe(false)
    expect(channel.best('s')).toBeNull()
  })
})
