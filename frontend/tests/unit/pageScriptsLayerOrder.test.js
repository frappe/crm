// Which page script wins: a later layer, so a site's script over the app's record.js
import { computed, nextTick, reactive } from 'vue'
import { addStoreLayer, replaceStoreLayer } from '@/pageScripts/merge'

const layer = (stores) =>
  computed(() => ({
    actions: [],
    quickActions: [],
    tabs: [],
    panelSections: [],
    statuses: [],
    activityTabs: [],
    tabOrder: [],
    panelSectionOrder: [],
    fields: {},
    order: {},
    ...stores,
  }))

describe('page script layers', () => {
  it("puts a later layer's order first, then the earlier layers' order", async () => {
    const context = reactive({})
    addStoreLayer(
      context,
      layer({
        actions: [{ name: 'a' }, { name: 'b' }, { name: 'c' }],
        tabOrder: ['activity', 'emails', 'notes'],
        panelSectionOrder: ['sla', 'connections'],
        order: { actions: ['a', 'b', 'c'] },
      }),
    )
    addStoreLayer(
      context,
      layer({
        tabOrder: ['notes'],
        panelSectionOrder: ['connections'],
        order: { actions: ['c'] },
      }),
    )
    await nextTick()
    expect(context.tabOrder).toEqual(['notes', 'activity', 'emails'])
    expect(context.panelSectionOrder).toEqual(['connections', 'sla'])
    expect(context.actions.map((action) => action.name)).toEqual([
      'c',
      'a',
      'b',
    ])
  })

  it('keeps every layer in a name list, the earlier layers first', async () => {
    const context = reactive({})
    addStoreLayer(context, layer({ statuses: ['Open', 'Won'] }))
    addStoreLayer(context, layer({ statuses: ['Lost', 'Open'] }))
    await nextTick()
    expect(context.statuses).toEqual(['Open', 'Won', 'Lost'])
  })

  it('swaps a named layer in its place, so its order still wins', async () => {
    const context = reactive({})
    addStoreLayer(context, layer({ tabOrder: ['activity', 'emails', 'notes'] }))
    const site = layer({ tabOrder: ['emails'] })
    addStoreLayer(context, site, 'Form', 'Site script')
    await nextTick()
    expect(context.tabOrder).toEqual(['emails', 'activity', 'notes'])
    const replaced = replaceStoreLayer(
      context,
      'Site script',
      layer({ tabOrder: ['notes'] }),
    )
    await nextTick()
    expect(replaced).toBe(site)
    expect(context.tabOrder).toEqual(['notes', 'activity', 'emails'])
  })
})
