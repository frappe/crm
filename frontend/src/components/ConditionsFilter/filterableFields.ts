import { createResource } from 'frappe-ui'

export const filterableFields = createResource({
  url: 'crm.api.lists.ui.get_list_controls',
  method: 'GET',
  transform: (controls) =>
    controls.filter_fields
      .filter((field) => !field.fieldname.startsWith('_'))
      .map((field) => ({ value: field.fieldname, ...field })),
})
