import schemaJson from '../../../crm/page_scripts/schema.json'
import { PageSchema } from './core/schema'

export { schemaJson }

/** The schema of a doctype's page for a view: the generic record page, or Lead's or Deal's. */
export function getPageSchema(doctype, view = 'Form') {
  const page = PageSchema.getPageOf(schemaJson, doctype)
  return new PageSchema(schemaJson, { view, page })
}
