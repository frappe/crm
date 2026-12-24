// A record page draws what scripts change (tabs, fields) only once the
// record's scripts ran, so a tab a script hides never shows first.
import fs from 'node:fs'
import path from 'node:path'
import { createApp, defineComponent, nextTick, reactive, ref } from 'vue'
import { SCRIPTS_WAIT_MS, useScriptsReady } from '@/composables/useScriptsReady'

const SRC = path.resolve(import.meta.dirname, '../../src')

function mountReady(document, hasNoScripts) {
  let areScriptsReady
  const app = createApp(
    defineComponent({
      setup() {
        areScriptsReady = useScriptsReady(document, hasNoScripts)
        return () => null
      },
    }),
  )
  app.mount(globalThis.document.createElement('div'))
  return { areScriptsReady, app }
}

describe('useScriptsReady', () => {
  afterEach(() => vi.useRealTimers())

  it('waits for the scripts of a loaded record, then turns true', async () => {
    const document = reactive({ doc: { name: 'CRM-DEAL-1' } })
    const { areScriptsReady, app } = mountReady(document, ref(false))
    expect(areScriptsReady.value).toBe(false)
    document.scriptsLoaded = true
    await nextTick()
    expect(areScriptsReady.value).toBe(true)
    app.unmount()
  })

  it('is true at once when the doctype has no scripts', () => {
    const { areScriptsReady, app } = mountReady(reactive({}), ref(true))
    expect(areScriptsReady.value).toBe(true)
    app.unmount()
  })

  it('turns true after the wait when the scripts never finish', async () => {
    vi.useFakeTimers()
    const { areScriptsReady, app } = mountReady(reactive({}), ref(false))
    vi.advanceTimersByTime(SCRIPTS_WAIT_MS - 1)
    await nextTick()
    expect(areScriptsReady.value).toBe(false)
    vi.advanceTimersByTime(1)
    await nextTick()
    expect(areScriptsReady.value).toBe(true)
    app.unmount()
  })

  it('stays true when a script turns up in the refreshed list', async () => {
    const hasNoScripts = ref(true)
    const { areScriptsReady, app } = mountReady(reactive({}), hasNoScripts)
    hasNoScripts.value = false
    await nextTick()
    expect(areScriptsReady.value).toBe(true)
    app.unmount()
  })
})

describe('record pages hold what scripts change until the scripts ran', () => {
  it.each(['Deal.vue', 'Lead.vue', 'MobileDeal.vue', 'MobileLead.vue'])(
    '%s draws its tabs only when areScriptsReady, waiting for page scripts',
    (file) => {
      const source = fs.readFileSync(path.join(SRC, 'pages', file), 'utf8')
      const tabs = source.indexOf('<Tabs')
      const holder = source.lastIndexOf('<div', tabs)
      expect(source.slice(holder, tabs)).toMatch(
        /v-if="doc\.name && areScriptsReady"/,
      )
      expect(source).toMatch(
        /const areScriptsReady = useScriptsReady\(document, hasNoPageScripts\)/,
      )
    },
  )

  it('RecordPage.vue draws its tabs only when areTabsReady', () => {
    const file = path.join(SRC, 'components/GenericRecord/RecordPage.vue')
    const source = fs.readFileSync(file, 'utf8')
    expect(source).toMatch(/v-if="!areTabsReady"/)
    expect(source).toMatch(
      /const areTabsReady = useScriptsReady\(document, hasNoScripts\)/,
    )
  })
})
