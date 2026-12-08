import { reactive } from 'vue'

const calls = []
let record
let hasNoScripts
vi.mock('frappe-ui', () => ({
  call: vi.fn(async (method, args) => calls.push({ method, args })),
}))
vi.mock('@/data/script', () => ({
  getScript: () => ({
    scripts: { list: { promise: Promise.resolve() } },
    hasNoScripts: { value: hasNoScripts },
  }),
}))
vi.mock('@/stores/meta', () => ({
  getMeta: () => ({
    doctypeMeta: {
      value: {
        fields: [
          { fieldname: 'status', fieldtype: 'Link' },
          { fieldname: 'lost_reason', fieldtype: 'Link' },
        ],
      },
    },
  }),
}))
vi.mock('@/data/document', () => ({ useDocument: () => record }))

const { setRecordValue } = await import('@/data/recordValue')

// a lead's record document, with the record script's status() hook as `hook`
function useLead(hook) {
  const saved = { name: 'L-1', status: 'New', lost_reason: null }
  const document = reactive({
    doc: { ...saved },
    originalDoc: saved,
    get: { loading: false, error: null },
    scriptsLoaded: true,
    reload: vi.fn(async () => {}),
    setDoc: vi.fn((doc) => (document.doc = doc)),
  })
  const triggerOnChange = async (fieldname, value) => {
    const oldValue = document.doc[fieldname]
    document.doc[fieldname] = value
    await hook(document.doc, oldValue)
  }
  record = { document, triggerOnChange }
  return document
}

beforeEach(() => {
  calls.length = 0
  hasNoScripts = false
})

describe('setRecordValue', () => {
  it('saves the value with what the hook added, as a Lost reason', async () => {
    const document = useLead(async (doc) => (doc.lost_reason = 'Price'))
    expect(await setRecordValue('CRM Lead', 'L-1', 'status', 'Lost')).toBe(true)
    expect(calls).toEqual([
      {
        method: 'frappe.client.set_value',
        args: {
          doctype: 'CRM Lead',
          name: 'L-1',
          fieldname: { status: 'Lost', lost_reason: 'Price' },
        },
      },
    ])
    // the cached record matches the server again
    expect(document.reload).toHaveBeenCalled()
  })

  it('saves nothing when the hook puts the old value back, as Cancel does', async () => {
    const document = useLead(async (doc, oldValue) => (doc.status = oldValue))
    expect(await setRecordValue('CRM Lead', 'L-1', 'status', 'Lost')).toBe(
      false,
    )
    expect(calls).toEqual([])
    expect(document.doc.status).toBe('New')
  })

  it('saves nothing when the hook throws', async () => {
    useLead(async () => {
      throw new Error('no')
    })
    expect(await setRecordValue('CRM Lead', 'L-1', 'status', 'Lost')).toBe(
      false,
    )
    expect(calls).toEqual([])
  })

  it('sets the value at once for a doctype with no record scripts', async () => {
    hasNoScripts = true
    record = null
    expect(await setRecordValue('Site Visit', 'V-1', 'stage', 'Done')).toBe(
      true,
    )
    expect(calls[0].args).toEqual({
      doctype: 'Site Visit',
      name: 'V-1',
      fieldname: { stage: 'Done' },
    })
  })
})
