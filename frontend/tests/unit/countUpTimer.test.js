import { afterEach, describe, expect, it, vi } from 'vitest'
import { createApp, h, ref } from 'vue'
import CountUpTimer from '@/components/CountUpTimer.vue'

let app, root
function mount() {
  root = document.createElement('div')
  const timer = ref(null)
  app = createApp({ setup: () => () => h(CountUpTimer, { ref: timer }) })
  app.mount(root)
  return timer.value
}

afterEach(() => {
  app.unmount()
  vi.useRealTimers()
})

describe('CountUpTimer', () => {
  it('formats a duration in seconds as it is', () => {
    const timer = mount()
    expect(timer.getTime(0)).toBe('0:00')
    expect(timer.getTime(59)).toBe('0:59')
    expect(timer.getTime(125)).toBe('2:05')
    expect(timer.getTime('3725')).toBe('1:02:05')
    expect(timer.getTime(NaN)).toBe('0:00')
  })

  it('counts up each second and starts again from 0:00 after stop', () => {
    vi.useFakeTimers()
    const timer = mount()
    timer.start()
    vi.advanceTimersByTime(61_000)
    expect(timer.updatedTime).toBe('1:01')
    expect(timer.stop()).toBe('1:01')
    expect(timer.updatedTime).toBe('0:00')

    timer.start()
    timer.start()
    vi.advanceTimersByTime(2_000)
    expect(timer.updatedTime).toBe('0:02')
  })
})
