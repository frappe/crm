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
vi.mock('@/data/document', () => ({ useDocument: () => record }))

const { setRecordValue } = await import('@/data/recordValue')

// a lead's record document, with the record script's status() hook as `hook`;
// a save runs `beforeSave` (which may stop it) and sends the changed fields
function useLead(hook, beforeSave = async () => true) {
  const saved = { name: 'L-1', status: 'New', lost_reason: null }
  const document = reactive({
    doc: { ...saved },
    originalDoc: saved,
    get: { loading: false, error: null },
    scriptsLoaded: true,
    reload: vi.fn(async () => {}),
    setDoc: vi.fn((doc) => (document.doc = doc)),
    save: {
      submit: vi.fn(async () => {
        if (!(await beforeSave(document.doc))) return
        calls.push({ method: 'save', args: changedFields(document) })
        document.originalDoc = { ...document.doc }
      }),
    },
  })
  const triggerOnChange = async (fieldname, value) => {
    const oldValue = document.doc[fieldname]
    document.doc[fieldname] = value
    await hook(document.doc, oldValue)
  }
  record = { document, triggerOnChange }
  return document
}

function changedFields({ doc, originalDoc }) {
  return Object.fromEntries(
    Object.keys(doc)
      .filter((key) => doc[key] !== originalDoc[key])
      .map((key) => [key, doc[key]]),
  )
}

beforeEach(() => {
  calls.length = 0
  hasNoScripts = false
})

describe('setRecordValue', () => {
  it("saves through the record's save, with what the hook added, as a Lost reason", async () => {
    const document = useLead(async (doc) => (doc.lost_reason = 'Price'))
    expect(await setRecordValue('CRM Lead', 'L-1', 'status', 'Lost')).toBe(true)
    // the record's save runs beforeSave and, once saved, afterSave; no toast
    expect(document.save.submit).toHaveBeenCalledWith(null, { quiet: true })
    expect(calls).toEqual([
      { method: 'save', args: { status: 'Lost', lost_reason: 'Price' } },
    ])
    expect(document.setDoc).not.toHaveBeenCalled()
  })

  it('saves nothing when the hook puts the old value back, as Cancel does', async () => {
    const document = useLead(async (doc, oldValue) => (doc.status = oldValue))
    expect(await setRecordValue('CRM Lead', 'L-1', 'status', 'Lost')).toBe(
      false,
    )
    expect(calls).toEqual([])
    expect(document.save.submit).not.toHaveBeenCalled()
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

  it('puts the record back when beforeSave stops the save, so the card goes back', async () => {
    const document = useLead(
      async () => {},
      async () => false,
    )
    expect(await setRecordValue('CRM Lead', 'L-1', 'status', 'Lost')).toBe(
      false,
    )
    expect(calls).toEqual([])
    expect(document.doc.status).toBe('New')
  })

  it('sets the value at once for a doctype with no record scripts', async () => {
    hasNoScripts = true
    record = null
    expect(await setRecordValue('Site Visit', 'V-1', 'stage', 'Done')).toBe(
      true,
    )
    expect(calls[0]).toEqual({
      method: 'frappe.client.set_value',
      args: {
        doctype: 'Site Visit',
        name: 'V-1',
        fieldname: { stage: 'Done' },
      },
    })
  })
})
