import { NO_VALUE } from '@framework/ui/FormLayout'

export const standardFieldsMeta = [
  {
    fieldname: 'name',
    label: 'Name',
    fieldtype: 'Data',
  },
  {
    fieldname: 'creation',
    label: 'Created On',
    fieldtype: 'Datetime',
  },
  {
    fieldname: 'modified',
    label: 'Last Modified',
    fieldtype: 'Datetime',
  },
  {
    fieldname: 'modified_by',
    label: 'Modified By',
    fieldtype: 'Link',
    options: 'User',
  },
  { label: 'Assigned To', fieldtype: 'Text', fieldname: '_assign' },
  {
    label: 'Owner',
    fieldtype: 'Link',
    fieldname: 'owner',
    options: 'User',
  },
  { label: 'Like', fieldtype: 'Data', fieldname: '_liked_by' },
]

// the kit's fieldtypes with no value, and the tables, which have no column of their own
export const noValueFieldTypes = [...NO_VALUE, 'Table', 'Table MultiSelect']
