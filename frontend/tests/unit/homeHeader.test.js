// The summary line holds its place while the brief loads, so the page below does not jump.
import { afterEach, describe, expect, it, vi } from 'vitest'
import { createApp } from 'vue'

vi.mock('frappe-ui', async () => {
  const { defineComponent, h } = await import('vue')
  return {
    Skeleton: defineComponent({
      setup: () => () => h('div', { class: 'fui-skeleton' }),
    }),
  }
})

vi.mock('@/stores/users', () => ({
  usersStore: () => ({ getUser: () => ({ first_name: 'Asha' }) }),
}))

const { default: HomeHeader } = await import('@/components/Home/HomeHeader.vue')

let app
let root

function mountHeader(props) {
  root = document.createElement('div')
  app = createApp(HomeHeader, props)
  app.mount(root)
  return root
}

afterEach(() => app?.unmount())

describe('HomeHeader', () => {
  it('shows a placeholder line until the brief has a count', () => {
    const header = mountHeader({ count: null })
    expect(header.querySelector('.fui-skeleton')).not.toBeNull()
    expect(header.querySelector('p')).toBeNull()
  })

  it('replaces the placeholder with the summary', () => {
    const header = mountHeader({ count: 0 })
    expect(header.querySelector('.fui-skeleton')).toBeNull()
    expect(header.querySelector('p').textContent).toBe(
      'Nothing needs you today',
    )
  })
})
