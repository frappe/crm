import { afterEach, describe, expect, it, vi } from 'vitest'
import { createApp, defineComponent, nextTick, reactive } from 'vue'
import { createMemoryHistory, createRouter } from 'vue-router'
import {
  getModeQuery,
  getViewPath,
  useArrangeModeUrl,
} from '@/components/GenericRecord/customize/arrangeModeUrl'

describe('getViewPath', () => {
  it('keys a record page the same with and without Arrange page', () => {
    expect(getViewPath('/deals/D-1?mode=arrange')).toBe('/deals/D-1')
    expect(getViewPath('/deals/D-1?from=list&mode=arrange#notes')).toBe(
      getViewPath('/deals/D-1?from=list'),
    )
  })

  it('keeps every other param, and another mode', () => {
    expect(getViewPath('/deals/D-1?from=list')).toBe('/deals/D-1?from=list')
    expect(getViewPath('/calendar?mode=week')).toBe('/calendar?mode=week')
  })
})

describe('getModeQuery', () => {
  it('adds and takes out mode=arrange and keeps the other params', () => {
    const query = { view: 'kanban', from: 'list' }
    expect(getModeQuery(query, true)).toEqual({ ...query, mode: 'arrange' })
    expect(getModeQuery({ ...query, mode: 'arrange' }, false)).toEqual(query)
    expect(getModeQuery(query, false)).toBe(query)
  })
})

describe('useArrangeModeUrl', () => {
  let app
  afterEach(() => app?.unmount())

  // a record page with the mode's state; `open` opens it as useCustomizePage does
  async function mount(url, { canOpen = true, isReady = true } = {}) {
    const page = reactive({ isOpen: false, isReady, kept: 0 })
    let modeUrl
    const router = createRouter({
      history: createMemoryHistory(),
      routes: [{ path: '/:path(.*)*', component: { render: () => null } }],
    })
    await router.push(url)
    const replace = vi.spyOn(router, 'replace')
    const Page = defineComponent({
      setup() {
        modeUrl = useArrangeModeUrl({
          isOpen: () => page.isOpen,
          canOpen: () => canOpen,
          isReady: () => page.isReady,
          open: async () => (page.isOpen = true),
          leave: (onKeep) => {
            page.kept++
            onKeep()
          },
        })
        return () => null
      },
    })
    app = createApp(Page)
    app.use(router)
    app.mount(document.createElement('div'))
    await flush()
    return { page, router, replace, modeUrl }
  }

  async function flush() {
    for (let i = 0; i < 5; i++) await nextTick()
    await new Promise((resolve) => setTimeout(resolve))
  }

  it('opens the mode from the link once the page is ready', async () => {
    const { page, replace } = await mount('/deals/D-1?mode=arrange#emails', {
      isReady: false,
    })
    expect(page.isOpen).toBe(false)
    page.isReady = true
    await flush()
    expect(page.isOpen).toBe(true)
    expect(replace).not.toHaveBeenCalled()
  })

  it('writes the param when the mode opens and takes it out when it closes, with replace', async () => {
    const { page, router, replace } = await mount('/deals/D-1?view=v1#calls')
    page.isOpen = true
    await flush()
    expect(router.currentRoute.value.fullPath).toBe(
      '/deals/D-1?view=v1&mode=arrange#calls',
    )
    page.isOpen = false
    await flush()
    expect(router.currentRoute.value.fullPath).toBe('/deals/D-1?view=v1#calls')
    expect(replace).toHaveBeenCalledTimes(2)
  })

  it('drops the param for one who may not arrange, and shows the page', async () => {
    const { page, router } = await mount('/deals/D-1?mode=arrange', {
      canOpen: false,
    })
    expect(page.isOpen).toBe(false)
    expect(router.currentRoute.value.fullPath).toBe('/deals/D-1')
  })

  it('asks to leave when the URL loses the param, and puts it back to keep editing', async () => {
    const { page, router } = await mount('/deals/D-1?mode=arrange')
    expect(page.isOpen).toBe(true)
    await router.replace('/deals/D-1')
    await flush()
    expect(page.kept).toBe(1)
    expect(router.currentRoute.value.query.mode).toBe('arrange')
  })

  // the menu's way in: Arrange page opens only once what it lists is known, as
  // the Connections card is dashed or not by this record's connections
  it('opens from requestOpen only once the page is ready', async () => {
    const { page, router, modeUrl } = await mount('/deals/D-1', {
      isReady: false,
    })
    modeUrl.requestOpen()
    await flush()
    expect(router.currentRoute.value.query.mode).toBe('arrange')
    expect(page.isOpen).toBe(false)
    page.isReady = true
    await flush()
    expect(page.isOpen).toBe(true)
  })
})
