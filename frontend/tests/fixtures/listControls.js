import { reactive } from 'vue'

/**
 * A stand-in for @/data/listControls. `answer` sets a doctype's List and
 * Kanban script rows, as get_list_controls returns them; `loads` has the
 * doctype of each loadListControls call. Make it in vi.hoisted, then
 * `vi.mock('@/data/listControls', () => controls.module)`.
 */
export function mockListControls() {
  const resources = {}
  const loads = []

  function getListControls(doctype) {
    resources[doctype] ||= reactive({ data: null })
    return resources[doctype]
  }

  function loadListControls(doctype) {
    loads.push(doctype)
    return Promise.resolve(getListControls(doctype).data)
  }

  function answer(doctype, rows) {
    getListControls(doctype).data = { list_scripts: rows }
  }

  return { module: { getListControls, loadListControls }, loads, answer }
}
