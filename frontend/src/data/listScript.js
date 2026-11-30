import { getScript } from '@/data/script'
import { getSettingStores } from '@/data/scriptSettings'
import { runSequentially } from '@/utils'
import { reactive } from 'vue'

/**
 * Run a doctype's list controllers: the class in its bundled `list.{js,ts}`,
 * then the classes in its List CRM Form Scripts. Returns the page context they
 * set: `actions` (as `header`), `columns`, `rowActions`, `bulkActions` and
 * `create`. `list` is the list's data and reload, as `this.list`.
 */
export function useListScript(doctype, list) {
  const context = reactive({ list, ...getInitialSettings() })
  const { setupScript } = getScript(doctype, 'List')

  async function run() {
    const controllers = (await setupScript(context)) || []
    const own = controllers.filter((controller) => !controller._isChildDoctype)
    await runSequentially(own.map((controller) => () => runHooks(controller)))
  }
  run().catch((error) =>
    console.error(`CRM Script: ${doctype} list script failed`, error),
  )

  return context
}

async function runHooks(controller) {
  await (controller.onLoad?.() ||
    controller.on_load?.() ||
    controller.onload?.())
  await (controller.onRender?.() ||
    controller.on_render?.() ||
    controller.refresh?.())
}

function getInitialSettings() {
  const settings = {}
  for (const [store, initial] of Object.entries(getSettingStores('List'))) {
    settings[store] = initial()
  }
  return settings
}
