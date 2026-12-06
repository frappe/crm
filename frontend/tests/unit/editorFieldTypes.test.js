// The layout editors' fieldtypes come from the kit registry, and offer what they offered
// before: every fieldtype a DocField can have, less each editor's own exclusions.
vi.mock('frappe-ui', async (original) => ({
  ...(await original()),
  createResource: () => ({ fetch() {}, loading: false }),
}))

const { editorFieldTypes } = await import('@/fieldKit/editorFieldTypes')
const { getMeta } = await import('@/stores/meta')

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

// each editor's restricted list before the registry
const LEFT_OUT_BEFORE = {
  details: [...BREAKS, 'Signature'],
  sidePanel: [...BREAKS, 'Table', 'Table MultiSelect', 'Signature', 'Image'],
  gridColumns: [...BREAKS, 'Table', 'Table MultiSelect', 'Image'],
}

const offeredBefore = (editor) =>
  DOCFIELD_TYPES.filter((type) => !LEFT_OUT_BEFORE[editor].includes(type))

describe('editorFieldTypes', () => {
  for (const editor of Object.keys(LEFT_OUT_BEFORE)) {
    it(`offers the ${editor} editor the fieldtypes it offered before`, () => {
      const offered = editorFieldTypes(editor)
      expect(
        DOCFIELD_TYPES.filter((type) => offered.includes(type)).sort(),
      ).toEqual(offeredBefore(editor).sort())
    })
  }

  it('offers no layout break', () => {
    for (const editor of Object.keys(LEFT_OUT_BEFORE))
      for (const type of BREAKS)
        expect(editorFieldTypes(editor)).not.toContain(type)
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
    expect(types.sort()).toEqual(offeredBefore('sidePanel').sort())
  })
})
