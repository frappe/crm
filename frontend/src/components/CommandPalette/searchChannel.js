import { shallowReactive } from 'vue'

const CACHE_SIZE = 50

/**
 * Sends one request at a time for a query that keeps changing; the latest query wins.
 * An answer is cached even when the text has moved on, so the caller can show it
 * filtered against the current text. `fetch(query)` returns a promise of the answer;
 * `accepts(query)` says whether a query is worth sending; `delay` waits for typing to
 * pause first. The cache is reactive, so computeds that read it update on each answer.
 */
export function createSearchChannel({ fetch, accepts, delay = 0, onError }) {
  const cache = shallowReactive(new Map())
  const failed = shallowReactive(new Set())
  const stale = new Set()
  let wanted = null
  let inFlight = null
  let timer = null
  let session = 0

  function needsRequest(query) {
    if (query == null || !accepts(query) || failed.has(query)) return false
    return !cache.has(query) || stale.has(query)
  }

  function search(query) {
    wanted = query
    failed.delete(query)
    clearTimeout(timer)
    timer = null
    if (!needsRequest(query)) return
    if (delay) timer = setTimeout(onPause, delay)
    else sendWanted()
  }

  // shows the cached answer at once and asks again
  function revalidate(query) {
    if (cache.has(query)) stale.add(query)
    search(query)
  }

  function onPause() {
    timer = null
    sendWanted()
  }

  async function sendWanted() {
    if (inFlight || !needsRequest(wanted)) return
    const query = wanted
    const request = { session }
    inFlight = request
    try {
      const answer = await fetch(query)
      if (request.session === session) remember(query, answer)
    } catch (error) {
      if (request.session !== session) return
      failed.add(query)
      onError?.(error, query)
    } finally {
      inFlight = null
      // a pending pause timer sends the latest text itself
      if (!timer) sendWanted()
    }
  }

  function remember(query, answer) {
    stale.delete(query)
    cache.delete(query)
    cache.set(query, answer)
    if (cache.size > CACHE_SIZE) cache.delete(cache.keys().next().value)
  }

  /**
   * The cached answer that best fits `query`: its own, else the longest cached
   * query it extends, else the shortest cached query that extends it (after a
   * backspace). Returns `{ query, answer }` or null.
   */
  function best(query) {
    if (cache.has(query)) return { query, answer: cache.get(query) }
    if (!query || !accepts(query)) return null
    const others = [...cache.keys()].filter(
      (cached) => cached && cached !== query,
    )
    const byLength = (a, b) => a.length - b.length
    const found =
      others
        .filter((cached) => query.startsWith(cached))
        .sort(byLength)
        .at(-1) ??
      others.filter((cached) => cached.startsWith(query)).sort(byLength)[0]
    return found ? { query: found, answer: cache.get(found) } : null
  }

  /** True while `query` is worth asking and its own answer has not landed. */
  function isPending(query) {
    return accepts(query) && !cache.has(query) && !failed.has(query)
  }

  /** Forgets every answer but `keep`'s; answers still on their way are dropped. */
  function clear(keep = null) {
    session++
    clearTimeout(timer)
    timer = null
    wanted = null
    failed.clear()
    for (const query of [...cache.keys()]) {
      if (query !== keep) cache.delete(query)
    }
  }

  return {
    search,
    revalidate,
    best,
    isPending,
    hasFailed: (query) => failed.has(query),
    clear,
  }
}
