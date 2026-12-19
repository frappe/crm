import { createLeadFields } from '../../leadFields'
import { getNewFields, parseDomains, toFormFields } from './formDraft'
import { call } from 'frappe-ui'

/*
 * Saves the web form piece's draft through `crm.api.settings`, as Settings
 * does: new fields first, then the form, then publishing it. It keeps the
 * form's name and every setting it sent, so a retry after a failed step
 * updates the same form and makes no field twice.
 */
export class FormPublisher {
  /* `form` is what save_form gets besides the fields; `savedFields` the saved form's rows, to keep its layout. */
  constructor({ name = null, form, savedFields = [] }) {
    this.name = name
    this.form = { ...form }
    this.savedFields = savedFields
  }

  get domains() {
    return this.form.allowed_embedding_domains || ''
  }

  /* `changes` are title and, for a new form, route and hidden_fields. Fills in the fieldname of each new row it makes. */
  async publish(rows, changes) {
    const newFields = getNewFields(rows)
    const created = await createLeadFields(newFields)
    for (const row of rows) {
      if (created[row.key]) row.fieldname = created[row.key]
    }
    const saved = await this.save({
      ...this.form,
      ...changes,
      fields: toFormFields(rows, this.savedFields),
    })
    await call('crm.api.settings.set_published', {
      name: this.name,
      published: true,
    })
    this.form = { ...this.form, published: 1 }
    return { ...saved, created: newFields.length }
  }

  /* Saves new "Allowed on" domains; false when they are the ones saved. */
  async saveDomains(text) {
    const domains = parseDomains(text).domains.join('\n')
    if (domains === parseDomains(this.domains).domains.join('\n')) return false
    await this.save({ ...this.form, allowed_embedding_domains: domains })
    return true
  }

  /* The form is kept only once the server took it. */
  async save(form = this.form) {
    const saved = await call('crm.api.settings.save_form', {
      name: this.name,
      form,
    })
    this.name = saved.name
    this.form = form
    return saved
  }
}
