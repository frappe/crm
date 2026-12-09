import { createDocument } from '@/composables/document'
import { getScript } from '@/data/script'
import { getSettingStores } from '@/data/scriptSettings'
import { runSequentially } from '@/utils'
import { rawComponent } from '@/utils/pageExtensions'
import { computed, reactive } from 'vue'

/**
 * Run a doctype's list scripts: its bundled `list.{js,ts}`, then its List CRM
 * Form Scripts (classes first, page scripts last). Returns the page context
 * they set: `actions` (as `header`), `columns`, `rowActions`, `bulkActions`,
 * `switches`, `emptyState`, `create`, `fetch` and `rowTitle`. `list` is the list's data
 * and reload, as `this.list`. `ready` resolves once the controllers ran, or
 * failed.
 */
export function useListScript(doctype, list) {
  return useViewScript(doctype, 'List', list)
}

/**
 * Run a doctype's kanban controller: its bundled `kanban.{js,ts}`. Returns
 * the context it sets for the cards: `columns`, `counts`, and `cardActions`
 * (a page script) or `activityTabs` (an old class). `list` is the board's
 * data and reload, as `this.list`.
 */
export function useKanbanScript(doctype, list) {
  return useViewScript(doctype, 'Kanban', list)
}

/**
 * Run a doctype's cards.js, what a card of its Cards view shows. Returns the
 * context it sets: `title`, `subtitle`, `body`, `bodyLines`, `footer` and
 * `columns` (utils/cards.js reads them).
 */
export function useCardsScript(doctype, list) {
  return useViewScript(doctype, 'Cards', list)
}

function useViewScript(doctype, view, list) {
  const context = reactive({ list, ...getInitialSettings(view) })
  const { setupScript } = getScript(doctype, view)

  async function run() {
    const controllers = (await setupScript(context)) || []
    const own = controllers.filter((controller) => !controller._isChildDoctype)
    await runSequentially(own.map((controller) => () => runHooks(controller)))
  }
  context.ready = run().catch((error) =>
    console.error(`CRM Script: ${doctype} ${view} script failed`, error),
  )

  return context
}

/**
 * Create a `doctype` record as its list scripts say: their `create` function,
 * or their dialog (mount `dialog.component` while `dialog.show`), else Quick
 * Entry, which calls `onCreated(doc)`. `values` are the new record's defaults.
 */
export function useListCreate(doctype, script, onCreated) {
  const dialog = reactive({
    show: false,
    defaults: {},
    component: computed(() => rawComponent(script.create?.component)),
    props: computed(() => script.create?.props || {}),
  })

  // a click before the scripts ran still gets their `create`
  async function create(values = {}) {
    await script.ready
    if (typeof script.create === 'function') return script.create(values)
    if (dialog.component) {
      dialog.defaults = values
      dialog.show = true
      return
    }
    createDocument(doctype, values, null, onCreated)
  }

  return { create, dialog }
}

async function runHooks(controller) {
  await (controller.onLoad?.() ||
    controller.on_load?.() ||
    controller.onload?.())
  await (controller.onRender?.() ||
    controller.on_render?.() ||
    controller.refresh?.())
}

function getInitialSettings(view) {
  const settings = {}
  for (const [store, initial] of Object.entries(getSettingStores(view))) {
    settings[store] = initial()
  }
  return settings
}
