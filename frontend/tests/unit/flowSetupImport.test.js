import { beforeEach, describe, expect, it, vi } from 'vitest'
import { shallowRef } from 'vue'

const call = vi.fn()
const createLeadFields = vi.fn()
const capture = vi.fn()
const leadImport = {
  dataImport: shallowRef({ name: 'DI-0001' }),
  preview: shallowRef(null),
  progress: shallowRef(null),
  createImport: vi.fn(),
  saveMapping: vi.fn(),
  runImport: vi.fn(),
}
const order = []

vi.mock('frappe-ui', () => ({ call: (...args) => call(...args) }))
vi.mock('@/components/FlowSetup/leadFields', () => ({
  createLeadFields: (...args) => createLeadFields(...args),
}))
vi.mock('@/composables/leadImport', () => ({ useLeadImport: () => leadImport }))
vi.mock('@/stores/meta', () => ({ getMeta: () => ({ meta: {} }) }))
vi.mock('@framework/ui/telemetry', () => ({
  useTelemetry: () => ({ capture }),
}))

const {
  NEW,
  NOTE,
  SKIP,
  getBlockReason,
  getColumns,
  getPreviewLeads,
  getSummary,
  guessType,
  isSentences,
  toMappings,
  toNewFields,
} = await import('@/components/FlowSetup/pieces/import/importColumns')
const { getDoneLine, getFailures, getResultKind } = await import(
  '@/components/FlowSetup/pieces/import/importResult'
)
const { useSheetImport } = await import(
  '@/components/FlowSetup/pieces/import/useSheetImport'
)

const FIELDS = [
  { fieldname: 'first_name', label: 'First Name' },
  { fieldname: 'last_name', label: 'Last Name' },
  { fieldname: 'email', label: 'Email' },
  { fieldname: 'mobile_no', label: 'Mobile No.' },
  { fieldname: 'organization', label: 'Organization' },
]

// Data Import's preview: a serial column first, then the file's columns
function makePreview(
  headers,
  rows,
  { total = rows.length, matched = {} } = {},
) {
  return {
    columns: [
      { header_title: 'Sr. No', skip_import: true },
      ...headers.map((header) =>
        matched[header]
          ? { header_title: header, df: { fieldname: matched[header] } }
          : { header_title: header, skip_import: true },
      ),
    ],
    data: rows.map((row, index) => [index + 1, ...row]),
    total_number_of_rows: total,
  }
}

const SCHOOL = makePreview(
  ['Full name', 'Mail', 'Company', 'Board', 'Remarks', 'Empty'],
  [
    [
      'Meenal Joshi',
      'meenal@greenfield.edu.in',
      'Greenfield Public School',
      'CBSE',
      'Met at EduFair, wants a callback in June',
      '',
    ],
    [
      'Ritu Saxena',
      'ritu@bluebell.in',
      'Bluebell High',
      'ICSE',
      'Asked for pricing for two campuses next term',
      '',
    ],
    [
      'Anand Verma',
      'anand@stmarys.in',
      "St. Mary's Convent",
      'CBSE',
      'Call after the board exams are over please',
      '',
    ],
  ],
)

describe('getColumns', () => {
  it('matches known headers, notes free text, offers a new field for the rest', () => {
    const columns = getColumns(SCHOOL, FIELDS)
    expect(columns.map((column) => column.target)).toEqual([
      'first_name',
      'email',
      'organization',
      NEW,
      NOTE,
      SKIP,
    ])
    expect(columns[3]).toMatchObject({ label: 'Board', sample: 'CBSE' })
  })

  it('keeps Data Import matches and drops a full name when First Name has a column', () => {
    const preview = makePreview(
      ['First Name', 'Full Name', 'ID'],
      [['Meenal', 'Meenal Joshi', '7']],
      {
        matched: {
          'First Name': 'first_name',
          'Full Name': 'lead_name',
          ID: 'name',
        },
      },
    )
    expect(getColumns(preview, FIELDS).map((column) => column.target)).toEqual([
      'first_name',
      SKIP,
      NEW,
    ])
  })
})

describe('guessType', () => {
  it('reads the samples', () => {
    expect(guessType(['a@b.in', 'c@d.com'], true)).toBe('email')
    expect(guessType(['2026-01-05'], true)).toBe('date')
    expect(guessType(['+91 98200 41120'], true)).toBe('phone')
    expect(guessType(['12', '40.5'], true)).toBe('number')
    expect(guessType(['CBSE', 'ICSE', 'CBSE'], true)).toBe('dropdown')
    expect(guessType(['Meenal'], true)).toBe('text')
  })

  it('makes no dropdown when the preview holds part of the file', () => {
    expect(guessType(['CBSE', 'ICSE', 'CBSE'], false)).toBe('text')
  })

  it('takes sentences as free text', () => {
    expect(isSentences(['Met at EduFair, wants a callback in June'])).toBe(true)
    expect(isSentences(['CBSE', 'ICSE'])).toBe(false)
    expect(isSentences([])).toBe(false)
  })
})

describe('mapping checks and lines', () => {
  it('blocks Import until the name, fields and new labels are right', () => {
    const columns = getColumns(SCHOOL, FIELDS)
    expect(getBlockReason(columns, FIELDS)).toBe('')
    columns[3].label = ' '
    expect(getBlockReason(columns, FIELDS)).toBe('Name the new field')
    columns[2].target = 'email'
    expect(getBlockReason(columns, FIELDS)).toBe('Two columns go to Email')
    columns[0].target = SKIP
    expect(getBlockReason(columns, FIELDS)).toBe(
      'Pick the column that holds the name',
    )
  })

  it('sums up what Import adds', () => {
    const columns = getColumns(SCHOOL, FIELDS)
    expect(getSummary(columns, 120)).toBe(
      'Adds 120 leads · 1 new field (Board) · 120 notes',
    )
    columns[3].target = SKIP
    columns[4].target = SKIP
    expect(getSummary(columns, 1)).toBe('Adds 1 lead')
  })

  it('maps notes and skipped columns to nothing, new fields to their fieldname', () => {
    const columns = getColumns(SCHOOL, FIELDS)
    columns[3].fieldname = 'custom_board'
    expect(toMappings(columns).map((m) => m.fieldname)).toEqual([
      'first_name',
      'email',
      'organization',
      'custom_board',
      '',
      '',
    ])
  })

  it('makes each new field once, a dropdown with the values seen', () => {
    const columns = getColumns(SCHOOL, FIELDS)
    expect(toNewFields(columns)).toEqual([
      {
        key: 'new:3',
        label: 'Board',
        fieldtype: 'Select',
        options: 'CBSE\nICSE',
      },
    ])
    columns[3].fieldname = 'custom_board'
    expect(toNewFields(columns)).toEqual([])
  })

  it('shows the first rows as import leads in the preview', () => {
    const leads = getPreviewLeads(getColumns(SCHOOL, FIELDS), SCHOOL)
    expect(leads[0]).toEqual({
      name: 'Meenal Joshi',
      organization: 'Greenfield Public School',
      source: 'import',
      status: 'New',
      draft: true,
    })
    expect(leads).toHaveLength(3)
  })

  it('marks them saved once the import has made them', () => {
    const leads = getPreviewLeads(getColumns(SCHOOL, FIELDS), SCHOOL, {
      draft: false,
    })
    expect(leads.every((lead) => lead.draft === false)).toBe(true)
  })
})

describe('result', () => {
  const result = {
    status: 'Partial Success',
    imported: 36,
    failedRows: [
      {
        row_indexes: '[5]',
        messages: JSON.stringify([{ message: '<b>Email</b> is not valid' }]),
      },
      { row_indexes: '[9]', messages: '[]' },
    ],
    warnings: [{ message: 'Skipping column Empty', type: 'info' }],
  }

  it('tells done, partial and failed apart', () => {
    expect(getResultKind({ status: 'Success' })).toBe('done')
    expect(getResultKind(result)).toBe('partial')
    expect(getResultKind({ status: 'Error' })).toBe('failed')
  })

  it('writes the step line', () => {
    expect(
      getDoneLine({
        result,
        fileName: 'school-leads.xlsx',
        created: ['Board'],
        notes: { added: 36, queued: false, failed: false },
      }),
    ).toBe(
      '36 leads imported from school-leads.xlsx · 1 field created: Board · 36 notes added · 2 failed',
    )
    expect(
      getDoneLine({
        result: { imported: 1, failedRows: [] },
        fileName: 'a.csv',
        created: [],
        notes: { added: 0, queued: true, failed: false },
      }),
    ).toBe('1 lead imported from a.csv · notes being added')
  })

  it('lists why rows failed, without info warnings', () => {
    expect(getFailures(result)).toEqual([
      { row: 4, message: 'Email is not valid' },
      { row: 8, message: 'Failed to import' },
    ])
  })
})

describe('useSheetImport', () => {
  beforeEach(() => {
    order.length = 0
    createLeadFields.mockClear()
    call.mockReset()
    capture.mockReset()
    leadImport.preview.value = SCHOOL
    createLeadFields.mockImplementation(async () => {
      order.push('fields')
      return { 'new:3': 'custom_board' }
    })
    leadImport.saveMapping.mockImplementation(async (mappings) => {
      order.push(['mapping', mappings[3].fieldname])
    })
    leadImport.runImport.mockImplementation(async () => {
      order.push('import')
      return { status: 'Success', imported: 3, failedRows: [], warnings: [] }
    })
    call.mockImplementation(async (method, args) => {
      order.push(['notes', args.column])
      return { notes: 3, queued: false }
    })
  })

  it('makes fields, saves the mapping, imports, then adds notes', async () => {
    const columns = getColumns(SCHOOL, FIELDS)
    const outcome = await useSheetImport().run(columns)
    expect(order).toEqual([
      'fields',
      ['mapping', 'custom_board'],
      'import',
      ['notes', 'Remarks'],
    ])
    expect(call).toHaveBeenCalledWith(
      'crm.api.setup.channels.add_import_notes',
      { data_import: 'DI-0001', column: 'Remarks' },
    )
    expect(outcome.notes).toEqual({ added: 3, queued: false, failed: false })
    expect(capture).toHaveBeenCalledWith(
      'setup_import_completed',
      expect.objectContaining({ status: 'Success', imported: 3 }),
    )
  })

  it('adds no notes when nothing went in, and makes fields once', async () => {
    leadImport.runImport.mockResolvedValue({
      status: 'Error',
      imported: 0,
      failedRows: [],
      warnings: [],
    })
    const columns = getColumns(SCHOOL, FIELDS)
    const sheet = useSheetImport()
    expect((await sheet.run(columns)).notes).toBeNull()
    await sheet.run(columns)
    expect(createLeadFields).toHaveBeenCalledTimes(1)
    expect(call).not.toHaveBeenCalled()
  })
})
