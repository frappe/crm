import { buildControllers } from '@/pageScripts/core/controller'
import { createDescription } from '@/pageScripts/core/describe'
import { createPage } from '@/pageScripts/core/page'
import { validateDefinition } from '@/pageScripts/core/validate'
import { toStores } from '@/pageScripts/items'
import { getPageSchema } from '@/pageScripts/schema'
import { computed, reactive, ref } from 'vue'

/**
 * A record file's `export default` run as a record page runs it, with no
 * page: `stores` (a computed) is what it writes into the page's stores, the
 * header as `actions`; `controller` its hooks as the record calls them;
 * `change(fieldname, value)` sets a field as the page does and runs its hook;
 * `problems` what it reported. `doc` is the record, with no name for a new one.
 */
export function runRecordScript(definition, options) {
  const { doctype, doc = {}, isPhone = false, call = vi.fn() } = options
  const context = reactive({ doc })
  const phone = ref(isPhone)
  const problems = []
  const report = (problem) => problems.push(problem)
  const host = {
    doc: () => context.doc,
    doctype: () => doctype,
    isNew: () => !context.doc.name,
    isDirty: () => false,
    isPhone: () => phone.value,
    call,
    open: vi.fn(),
    toast: { success: vi.fn(), error: vi.fn(), info: vi.fn() },
  }
  const schema = getPageSchema(doctype)
  const page = createPage(host, schema, report)
  validateDefinition(definition, schema, { report, doctype })
  const [controller] = buildControllers(definition, {
    className: doctype.replace(/\s+/g, ''),
    page,
    report,
    onStopped: (error) => host.toast.error(error.message),
  })
  const description = createDescription(definition, schema, page, report)
  const stores = computed(() =>
    toStores(description.value, { schema, page, report, doctype }),
  )
  async function change(fieldname, value) {
    const oldValue = context.doc[fieldname]
    context.doc[fieldname] = value
    await controller[fieldname]?.call({ value, oldValue })
  }
  return { context, page, host, stores, controller, change, problems, phone }
}

/** A store's item of this name (`key` for a quick action). */
export function itemNamed(items, name) {
  return items.find((item) => (item.key ?? item.name) === name)
}
