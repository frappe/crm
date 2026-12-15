// The layout editors' fieldtypes come from the kit registry: every type the kit draws,
// less each editor's own exclusions. A grid still shows a column the kit cannot draw.
vi.mock('frappe-ui', async (original) => ({
  ...(await original()),
  createResource: () => ({ fetch() {}, loading: false }),
}))

import { editorFieldTypes, isGridColumn } from '@/fieldKit/editorFieldTypes'
import { getMeta } from '@/stores/meta'

// Frappe develop's DocField fieldtype options, and `User`, CRM's name for a Link to User
const DOCFIELD_TYPES = [
  'Autocomplete',
  'Attach',
  'Attach Image',
  'Attachment Gallery',
  'Barcode',
  'Button',
  'Check',
  'Code',
  'Color',
  'Column Break',
  'Currency',
  'Data',
  'Date',
  'Datetime',
  'Duration',
  'Dynamic Link',
  'Float',
  'Fold',
  'Geolocation',
  'Heading',
  'HTML',
  'HTML Editor',
  'Icon',
  'Image',
  'Int',
  'JSON',
  'Link',
  'Long Text',
  'Markdown Editor',
  'Password',
  'Percent',
  'Phone',
  'Read Only',
  'Rating',
  'Section Break',
  'Select',
  'Signature',
  'Small Text',
  'Tab Break',
  'Table',
  'Table MultiSelect',
  'Text',
  'Text Editor',
  'Time',
  'Vue Component',
  'User',
]

const BREAKS = ['Section Break', 'Column Break', 'Tab Break']

// the kit has no control for these, so no editor offers them (owner, frappe/crm#3803)
const WITHOUT_CONTROL = [
  'Attachment Gallery',
  'Barcode',
  'Fold',
  'Signature',
  'Vue Component',
]

// what each editor leaves out
const LEFT_OUT = {
  details: [...BREAKS, ...WITHOUT_CONTROL],
  sidePanel: [
    ...BREAKS,
    ...WITHOUT_CONTROL,
    'Table',
    'Table MultiSelect',
    'Image',
  ],
  gridRow: [
    ...BREAKS,
    ...WITHOUT_CONTROL,
    'Table',
    'Table MultiSelect',
    'Attachment Gallery',
  ],
  gridColumns: [
    ...BREAKS,
    ...WITHOUT_CONTROL,
    'Table',
    'Table MultiSelect',
    'Image',
    'Attachment Gallery',
  ],
}

const offeredTo = (editor) =>
  DOCFIELD_TYPES.filter((type) => !LEFT_OUT[editor].includes(type))

describe('editorFieldTypes', () => {
  for (const editor of Object.keys(LEFT_OUT)) {
    it(`offers the ${editor} editor what the kit draws`, () => {
      const offered = editorFieldTypes(editor)
      expect(
        DOCFIELD_TYPES.filter((type) => offered.includes(type)).sort(),
      ).toEqual(offeredTo(editor).sort())
    })
  }
})

describe('isGridColumn', () => {
  it('keeps a column the kit cannot draw, not breaks or tables', () => {
    for (const fieldtype of ['Data', 'Barcode', 'Signature', 'Icon'])
      expect(isGridColumn({ fieldtype }), fieldtype).toBe(true)
    for (const fieldtype of [
      ...BREAKS,
      'Table',
      'Table MultiSelect',
      'Image',
      'Attachment Gallery',
    ])
      expect(isGridColumn({ fieldtype }), fieldtype).toBe(false)
  })
})

describe("getFields with an editor's fieldtypes", () => {
  it('keeps only the fields of those fieldtypes', () => {
    const { doctypesMeta, getFields } = getMeta('ET Record')
    doctypesMeta['ET Record'] = {
      fields: DOCFIELD_TYPES.map((fieldtype, index) => ({
        fieldname: `f${index}`,
        fieldtype,
      })),
    }
    const types = getFields({
      restrictNoValueFields: false,
      fieldtypes: editorFieldTypes('sidePanel'),
    }).map((field) => field.fieldtype)
    expect(types.sort()).toEqual(offeredTo('sidePanel').sort())
  })
})
