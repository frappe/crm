import { CreateRecordKey, RecordLinkKey } from '@framework/ui/FormLayout'
import { inject, provide, toValue } from 'vue'

/**
 * A script's own Link handlers for one field, provided over the host's: `create`
 * replaces quick entry and sets the value itself, `link` opens the value its own
 * way, and `edit` edits it in place of a record page. `field` is the field as the
 * surface decided it, a getter or a ref.
 */
export function provideScriptLinks(field) {
  const createRecord = inject(CreateRecordKey, null)
  const recordLink = inject(RecordLinkKey, null)

  // the script's `create` takes the typed text, which the kit puts last in `values`
  // and CRM's phone Link sends as the `values` text itself
  provide(CreateRecordKey, {
    open(doctype, options) {
      const create = toValue(field).create
      if (!create) return createRecord?.open(doctype, options)
      const { values } = options
      const text =
        typeof values === 'string' ? values : Object.values(values).at(-1)
      create(text ?? '', () => {})
      return Promise.resolve(null)
    },
    useRight: (doctype) => createRecord?.useRight(doctype),
  })

  provide(RecordLinkKey, {
    href(doctype, name) {
      const href = recordLink?.href(doctype, name)
      if (href || !toValue(field).edit) return href ?? null
      return `/app/${doctype.toLowerCase().replace(/ /g, '-')}/${encodeURIComponent(name)}`
    },
    open(doctype, name) {
      const { link, edit } = toValue(field)
      if (link) return link(name)
      if (edit) return edit(name)
      recordLink?.open(doctype, name)
    },
  })
}

/** Whether a script gave the field Link handlers of its own. */
export function hasScriptLinks(field) {
  return Boolean(field.create || field.link || field.edit)
}
