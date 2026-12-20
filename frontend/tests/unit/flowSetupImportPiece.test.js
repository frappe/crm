import { afterEach, describe, expect, it, vi } from 'vitest'
import { createApp, h, nextTick, reactive, ref, shallowRef } from 'vue'

const stub = (tag) => ({
  inheritAttrs: false,
  setup:
    (_, { attrs }) =>
    () =>
      h(tag, attrs),
})
const PREVIEW = {
  columns: [
    { header_title: 'Sr. No', skip_import: true },
    { header_title: 'First Name', df: { fieldname: 'first_name' } },
  ],
  data: [[1, 'Meenal']],
  total_number_of_rows: 1,
}
const sheet = {
  preview: shallowRef(null),
  progress: shallowRef(null),
  read: vi.fn(async () => (sheet.preview.value = PREVIEW)),
  run: vi.fn(),
}

vi.mock('frappe-ui', () => ({
  Button: stub('button'),
  Progress: stub('div'),
}))
vi.mock('@/components/Icons/LoadingIndicator.vue', () => ({
  default: stub('div'),
}))
vi.mock('@/components/FlowSetup/pieces/import/ImportColumns.vue', () => ({
  default: stub('div'),
}))
vi.mock('@/components/FlowSetup/pieces/import/ImportExportTips.vue', () => ({
  default: stub('div'),
}))
vi.mock('@/components/FlowSetup/pieces/import/ImportFailures.vue', () => ({
  default: stub('div'),
}))
vi.mock('@/components/FlowSetup/pieces/import/useSheetUpload', () => ({
  SHEET_TYPES: ['.csv'],
  useSheetUpload: () => ({
    upload: vi.fn(async () => '/files/leads.csv'),
    fileName: ref('leads.csv'),
    progress: ref(0),
  }),
}))
vi.mock('@/components/FlowSetup/pieces/import/useSheetImport', () => ({
  useSheetImport: () => sheet,
  getCreatedLabels: () => [],
}))
vi.mock('@/stores/meta', () => ({
  getMeta: () => ({
    getFields: () => [
      { fieldname: 'first_name', label: 'First Name', fieldtype: 'Data' },
    ],
    meta: { reload: vi.fn() },
  }),
}))

const { default: ImportPiece } = await import(
  '@/components/FlowSetup/pieces/ImportPiece.vue'
)

describe('spreadsheet piece', () => {
  let app

  afterEach(() => app?.unmount())

  it("takes the sheet's draft rows out of the preview when it closes unimported", async () => {
    const setup = {
      state: reactive({ busy: false, open: { key: 'import', change: true } }),
      setupPreview: reactive({
        leads: [{ name: 'Nina Patel', source: 'form' }],
      }),
      say: vi.fn(),
      cancelChange: vi.fn(),
    }
    const root = document.createElement('div')
    app = createApp(ImportPiece)
    app.config.globalProperties.__ = (text, args = []) =>
      text.replace(/{(\d+)}/g, (_, index) => args[index])
    app.provide('flowSetup', setup)
    app.mount(root)

    const input = root.querySelector('input[type="file"]')
    Object.defineProperty(input, 'files', {
      value: [new File(['First Name\nMeenal'], 'leads.csv')],
    })
    input.dispatchEvent(new Event('change'))
    await vi.waitFor(() =>
      expect(setup.setupPreview.leads.map((lead) => lead.name)).toEqual([
        'Nina Patel',
        'Meenal',
      ]),
    )

    app.unmount()
    app = null
    expect(setup.setupPreview.leads).toEqual([
      { name: 'Nina Patel', source: 'form' },
    ])
  })
})
