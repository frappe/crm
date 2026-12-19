import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { effectScope, nextTick, ref } from 'vue'

vi.mock('frappe-ui', () => ({}))

const { APPLY_TIMES } = await import('@/components/FlowSetup/flowSetup')
const { useApplyPlay } = await import(
  '@/components/FlowSetup/preview/applyPlay'
)

let scope
function start(region = 'rows') {
  const working = ref(null)
  scope = effectScope()
  const play = scope.run(() =>
    useApplyPlay(
      () => working.value,
      () => region,
    ),
  )
  return { working, play }
}

beforeEach(() => vi.useFakeTimers())
afterEach(() => {
  scope?.stop()
  vi.useRealTimers()
})

describe('useApplyPlay', () => {
  it('presses, brings the change in, then the glow ends', async () => {
    const { working, play } = start('owners')
    working.value = {
      piece: 'owners',
      label: 'Turning on the rule',
      done: false,
    }
    await nextTick()
    expect(play).toMatchObject({
      on: true,
      label: 'Turning on the rule',
      region: 'owners',
      pressed: false,
      applied: false,
      hot: '',
    })

    vi.advanceTimersByTime(APPLY_TIMES.press)
    expect(play.pressed).toBe(true)
    vi.advanceTimersByTime(APPLY_TIMES.applied - APPLY_TIMES.press)
    expect(play).toMatchObject({ pressed: false, applied: true, hot: 'owners' })
    vi.advanceTimersByTime(APPLY_TIMES.glow - APPLY_TIMES.applied)
    expect(play.hot).toBe('')
    expect(play.applied).toBe(true)
  })

  it('says Done, and keeps the label while the line fades out', async () => {
    const { working, play } = start()
    working.value = { piece: 'import', label: 'Adding your leads', done: false }
    await nextTick()
    working.value.done = true
    await nextTick()
    expect(play.done).toBe(true)

    working.value = null
    await nextTick()
    expect(play).toMatchObject({
      on: false,
      done: true,
      label: 'Adding your leads',
      applied: false,
    })
  })

  it('stops a play that ends early', async () => {
    const { working, play } = start('brand')
    working.value = {
      piece: 'website',
      label: 'Setting your brand',
      done: false,
    }
    await nextTick()
    working.value = null
    await nextTick()
    vi.advanceTimersByTime(APPLY_TIMES.glow)
    expect(play).toMatchObject({ pressed: false, applied: false, hot: '' })
  })
})
