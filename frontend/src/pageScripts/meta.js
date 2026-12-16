import { getMeta } from '@/stores/meta'
import { frappeRequest } from 'frappe-ui'
import { watch } from 'vue'

const META_WAIT_MS = 10000

/**
 * The fields a page script may name on a doctype: its fieldnames, and
 * `<table>.<column>` for each Table field, with each table's child doctype
 * and class name. Waits for the doctype's meta to load.
 */
export async function getDoctypeFields(doctype) {
  const doctypesMeta = await waitForMeta(doctype)
  const names = []
  const childDoctypes = {}
  const childClasses = {}
  for (const field of doctypesMeta[doctype].fields || []) {
    names.push(field.fieldname)
    if (!isTable(field)) continue
    childDoctypes[field.fieldname] = field.options
    childClasses[field.fieldname] = field.options.replace(/\s+/g, '')
    for (const column of doctypesMeta[field.options]?.fields || []) {
      names.push(`${field.fieldname}.${column.fieldname}`)
    }
  }
  return { names, childDoctypes, childClasses }
}

function waitForMeta(doctype) {
  const { doctypesMeta } = getMeta(doctype)
  if (doctypesMeta[doctype]) return Promise.resolve(doctypesMeta)
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      stop()
      reject(new Error(`no meta for ${doctype}`))
    }, META_WAIT_MS)
    const stop = watch(
      () => doctypesMeta[doctype],
      (meta) => {
        if (!meta) return
        clearTimeout(timer)
        stop()
        resolve(doctypesMeta)
      },
    )
  })
}

function isTable(field) {
  return (
    ['Table', 'Table MultiSelect'].includes(field.fieldtype) && field.options
  )
}

/**
 * The names of the doctype's Side Panel layout sections, where the schema says
 * they come from. The source is a read, so it is a GET: its API takes no POST.
 */
export async function getDynamicNames(schema, key, doctype) {
  const dynamic = schema.getKeyOnPage(key)?.dynamic
  if (!dynamic?.source || dynamic.source === 'meta') return null
  const sections = await frappeRequest({
    url: `/api/method/${dynamic.source}`,
    method: 'GET',
    params: { doctype },
  })
  return (sections || [])
    .map((section) => section[dynamic.take])
    .filter(Boolean)
}
