// Which page script wins: a later layer, so a site's script over the app's record.js
import { computed, nextTick, reactive } from 'vue'
import { addStoreLayer } from '@/pageScripts/merge'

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
})
