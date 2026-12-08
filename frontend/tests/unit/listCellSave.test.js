import { useListCellSave } from '@/composables/listCellSave'
import { effectScope, ref } from 'vue'

const saved = vi.hoisted(() => [])
const records = vi.hoisted(() => ({ cached: {}, loaded: {}, scripts: false }))
const loads = vi.hoisted(() => [])
const conflict = vi.hoisted(() => ({ next: false }))

// only the network and the record cache are faked; the edit rules are the real ones
vi.mock('@/data/document', () => ({
  getCachedRecord: (doctype, name) => records.cached[name] || null,
  loadRecord: async (doctype, name) => {
    loads.push(name)
    return records.loaded[name]
  },
  hasFormScripts: async () => records.scripts,
  updateCachedRecord: () => {},
  saveRecordValues: async (doctype, name, values, original) => {
    if (conflict.next) {
      conflict.next = false
      throw Object.assign(new Error('changed'), {
        exc_type: 'TimestampMismatchError',
      })
    }
    saved.push({ name, values, original })
    return `m${saved.length}`
  },
}))
const toasts = vi.hoisted(() => [])
vi.mock('frappe-ui', () => ({
  toast: {
    success: (text, options) => toasts.push({ text, options }),
    error: (text) => toasts.push({ text }),
    info: (text) => toasts.push({ text }),
  },
}))

const asked = vi.hoisted(() => ({ reason: null, count: 0 }))
vi.mock('@/composables/lostReason', () => ({
  askLostReason: async () => {
    asked.count++
    return asked.reason
  },
}))
vi.mock('@/stores/statuses', () => ({
  statusesStore: () => ({
    dealStatuses: {
      data: [
        { name: 'Qualification', type: 'Open' },
        { name: 'Lost', type: 'Lost' },
      ],
    },
  }),
}))

vi.mock('@/data/recordLocks', () => ({
  getCurrentRoles: async () => ['Sales User'],
}))

const website = {
  fieldname: 'website',
  label: 'Website',
  field: { fieldname: 'website', fieldtype: 'Data', label: 'Website' },
}
const industry = {
  fieldname: 'industry',
  label: 'Industry',
  field: {
    fieldname: 'industry',
    fieldtype: 'Link',
    label: 'Industry',
    reqd: 1,
  },
}

const scopes = []

function setup(rows, doctype = 'CRM Organization') {
  const refreshed = []
  const onSaved = vi.fn()
  const scope = effectScope()
  scopes.push(scope)
  const cells = scope.run(() =>
    useListCellSave({
      doctype,
      meta: ref({ fields: [website.field, industry.field] }),
      getRow: (name) => rows.find((row) => row.name === name),
      refreshRow: (name) => refreshed.push(name),
      onSaved,
    }),
  )
  return { cells, refreshed, onSaved, scope }
}

const tick = () => new Promise((resolve) => setTimeout(resolve, 0))

// a test's batches settle a task later; its undo key listener goes with its scope
afterEach(async () => {
  await tick()
  await tick()
  scopes.splice(0).forEach((scope) => scope.stop())
})

beforeEach(() => {
  saved.length = 0
  records.cached = {}
  records.loaded = {}
  records.scripts = false
  loads.length = 0
  asked.reason = null
  asked.count = 0
  toasts.length = 0
  conflict.next = false
})

describe('list cell save', () => {
  it('saves a cell with the value it showed as original, writes the row and reads it again', async () => {
    const row = { name: 'Acme', website: '' }
    const { cells, refreshed } = setup([row])
    await cells.saveCell({
      row,
      column: website,
      value: 'acme.com',
      previous: '',
    })
    expect(saved).toEqual([
      {
        name: 'Acme',
        values: { website: 'acme.com' },
        original: { website: '' },
      },
    ])
    expect(row).toMatchObject({ website: 'acme.com' })
    expect(refreshed).toEqual(['Acme'])
  })

  it('refuses a field a page script made read-only, and a required field left empty', async () => {
    const row = { name: 'Acme' }
    const { cells } = setup([row])
    const overrides = { website: { read_only: true } }
    records.cached.Acme = { doc: row, overrides }
    expect(cells.canEditCell(row, website)).toBe(false)
    records.scripts = true
    records.loaded.Acme = { doc: row, overrides }
    await expect(
      cells.saveCell({ row, column: website, value: 'x', previous: '' }),
    ).rejects.toThrow('Website cannot be edited here')
    records.loaded.Acme = { doc: row, overrides: {} }
    await expect(
      cells.saveCell({ row, column: industry, value: '', previous: 'Retail' }),
    ).rejects.toThrow('Industry is required')
    expect(saved).toEqual([])
  })

  it('loads the record for a depends-on rule and follows it, not the row', async () => {
    const amount = {
      fieldname: 'amount',
      label: 'Amount',
      field: {
        fieldname: 'amount',
        fieldtype: 'Currency',
        label: 'Amount',
        read_only_depends_on: "eval:doc.status=='Won'",
      },
    }
    const row = { name: 'Acme', amount: 5 }
    const { cells } = setup([row])
    // the row has no status: the cell looks editable until the record answers
    expect(cells.canEditCell(row, amount)).toBe(true)
    records.loaded.Acme = { doc: { ...row, status: 'Won' }, overrides: {} }
    await expect(
      cells.saveCell({ row, column: amount, value: 9, previous: 5 }),
    ).rejects.toThrow('Amount cannot be edited here')
    expect(loads).toEqual(['Acme'])
    expect(saved).toEqual([])
  })

  it('keeps a submitted row read-only but for allow_on_submit fields', async () => {
    const notes = {
      fieldname: 'notes',
      label: 'Notes',
      field: {
        fieldname: 'notes',
        fieldtype: 'Data',
        label: 'Notes',
        allow_on_submit: 1,
      },
    }
    const row = { name: 'Acme', docstatus: 1 }
    const { cells } = setup([row])
    expect(cells.canEditCell(row, website)).toBe(false)
    expect(cells.canEditCell(row, notes)).toBe(true)
    await cells.saveCell({ row, column: notes, value: 'ok', previous: '' })
    expect(saved).toHaveLength(1)
  })

  it('refuses clearing a field mandatory_depends_on requires on the record', async () => {
    const reason = {
      fieldname: 'lost_reason',
      label: 'Lost Reason',
      field: {
        fieldname: 'lost_reason',
        fieldtype: 'Data',
        label: 'Lost Reason',
        mandatory_depends_on: "eval:doc.status=='Lost'",
      },
    }
    const row = {
      name: 'Acme',
      status: 'Lost',
      lost_reason: 'x',
    }
    const { cells } = setup([row])
    expect(cells.isCellRequired(row, reason)).toBe(true)
    records.loaded.Acme = { doc: row, overrides: {} }
    await expect(
      cells.saveCell({ row, column: reason, value: '', previous: 'x' }),
    ).rejects.toThrow('Lost Reason is required')
  })

  it('shows the newer value again when someone changed the field since the list loaded', async () => {
    const row = { name: 'Acme' }
    const { cells, refreshed } = setup([row])
    conflict.next = true
    await expect(
      cells.saveCell({ row, column: website, value: 'x', previous: '' }),
    ).rejects.toThrow('Someone changed this field')
    expect(refreshed).toEqual(['Acme'])
  })

  const edit = (cells, row, column, value) =>
    cells.saveCell({ row, column, value, previous: row[column.fieldname] })
  const undoKey = () =>
    window.dispatchEvent(
      new KeyboardEvent('keydown', { key: 'z', ctrlKey: true }),
    )
  const settle = async () => {
    await tick()
    await tick()
  }

  it('shows one toast for a paste and undoes it per record, with what the paste wrote as original', async () => {
    const rows = [
      { name: 'Acme', website: 'old-a' },
      { name: 'Initech', website: 'old-i' },
    ]
    const { cells, onSaved } = setup(rows)
    await Promise.all(rows.map((row) => edit(cells, row, website, 'new')))
    await settle()
    expect(toasts.map((t) => t.text)).toEqual(['Updated 2 cells'])
    expect(onSaved).toHaveBeenCalledTimes(1)

    saved.length = 0
    await toasts[0].options.action.onClick()
    expect(saved).toEqual([
      {
        name: 'Acme',
        values: { website: 'old-a' },
        original: { website: 'new' },
      },
      {
        name: 'Initech',
        values: { website: 'old-i' },
        original: { website: 'new' },
      },
    ])
  })

  it('does not overwrite a field someone changed since the batch saved it', async () => {
    const row = { name: 'Acme', website: 'old' }
    const { cells, refreshed } = setup([row])
    await edit(cells, row, website, 'new')
    await settle()
    saved.length = 0
    // the server finds the field no longer holds what the batch wrote
    conflict.next = true
    undoKey()
    await settle()
    expect(saved).toEqual([])
    expect(toasts.at(-1).text).toBe(
      'Someone changed this field since the list loaded. Try again.',
    )
    expect(refreshed.at(-1)).toBe('Acme')
  })

  it("undoes one record's cells together, each back from what this list wrote", async () => {
    const row = { name: 'Acme', website: 'old', industry: 'Retail' }
    const { cells } = setup([row])
    await edit(cells, row, website, 'new')
    await settle()
    await edit(cells, row, industry, 'Tech')
    await settle()
    saved.length = 0
    undoKey()
    await settle()
    undoKey()
    await settle()
    expect(saved).toEqual([
      {
        name: 'Acme',
        values: { industry: 'Retail' },
        original: { industry: 'Tech' },
      },
      {
        name: 'Acme',
        values: { website: 'old' },
        original: { website: 'new' },
      },
    ])
  })

  it('drops a cell from undo once a later save replaced its value', async () => {
    const row = { name: 'Acme', website: 'one' }
    const { cells } = setup([row])
    await edit(cells, row, website, 'two')
    await settle()
    await edit(cells, row, website, 'three')
    await settle()
    saved.length = 0
    undoKey()
    await settle()
    undoKey()
    await settle()
    // the second edit undoes to "two"; nothing brings back "one" over it
    expect(saved).toEqual([
      {
        name: 'Acme',
        values: { website: 'two' },
        original: { website: 'three' },
      },
    ])
  })

  it("lets a toast's Undo act only while its batch is the latest", async () => {
    const rows = [
      { name: 'Acme', website: 'a' },
      { name: 'Initech', website: 'i' },
    ]
    const { cells } = setup(rows)
    await Promise.all(rows.map((row) => edit(cells, row, website, 'pasted')))
    await settle()
    const pasteUndo = toasts[0].options.action.onClick
    await edit(cells, rows[0], industry, 'Tech')
    await settle()
    saved.length = 0
    await pasteUndo()
    expect(saved).toEqual([])
    expect(toasts.at(-1).text).toBe('Only the latest change can be undone')
  })

  it('stops listening for Ctrl/⌘+Z when its scope ends, as when editing turns off', async () => {
    const row = { name: 'Acme', website: 'old' }
    const { cells, scope } = setup([row])
    await edit(cells, row, website, 'new')
    await settle()
    scope.stop()
    saved.length = 0
    undoKey()
    await settle()
    expect(saved).toEqual([])
  })

  const status = {
    fieldname: 'status',
    label: 'Status',
    field: { fieldname: 'status', fieldtype: 'Link', label: 'Status' },
  }

  it('asks a Lost status for its reason and saves them together', async () => {
    const row = { name: 'D-1', status: 'Qualification' }
    const { cells } = setup([row], 'CRM Deal')
    records.loaded['D-1'] = {
      doc: { ...row, lost_reason: null },
      overrides: {},
    }
    asked.reason = { lost_reason: 'Price', lost_notes: '' }
    await cells.saveCell({
      row,
      column: status,
      value: 'Lost',
      previous: 'Qualification',
    })
    expect(asked.count).toBe(1)
    expect(saved).toEqual([
      {
        name: 'D-1',
        values: { status: 'Lost', lost_reason: 'Price', lost_notes: '' },
        original: {
          status: 'Qualification',
          lost_reason: null,
          lost_notes: undefined,
        },
      },
    ])
  })

  it('never sets a Lost status without a reason: Cancel stops the save', async () => {
    const row = { name: 'D-1', status: 'Qualification' }
    const { cells } = setup([row], 'CRM Deal')
    records.loaded['D-1'] = { doc: row, overrides: {} }
    await expect(
      cells.saveCell({
        row,
        column: status,
        value: 'Lost',
        previous: 'Qualification',
      }),
    ).rejects.toThrow('A Lost status needs a reason')
    expect(saved).toEqual([])
  })

  it('asks nothing for another status, or when the record already has a reason', async () => {
    const row = { name: 'D-1', status: 'Lost' }
    const { cells } = setup([row], 'CRM Deal')
    records.loaded['D-1'] = {
      doc: { ...row, lost_reason: 'Price' },
      overrides: {},
    }
    await cells.saveCell({
      row,
      column: status,
      value: 'Qualification',
      previous: 'Lost',
    })
    await cells.saveCell({
      row,
      column: status,
      value: 'Lost',
      previous: 'Qualification',
    })
    expect(asked.count).toBe(0)
    expect(saved.map((s) => s.values)).toEqual([
      { status: 'Qualification' },
      { status: 'Lost' },
    ])
  })

  it('skips a pasted Lost status without a reason instead of asking each record', async () => {
    const rows = [
      { name: 'D-1', status: 'Qualification' },
      { name: 'D-2', status: 'Qualification' },
      { name: 'D-3', status: 'Qualification' },
    ]
    const { cells } = setup(rows, 'CRM Deal')
    records.loaded['D-1'] = { doc: rows[0], overrides: {} }
    records.loaded['D-2'] = { doc: rows[1], overrides: {} }
    records.loaded['D-3'] = {
      doc: { ...rows[2], lost_reason: 'Price' },
      overrides: {},
    }
    asked.reason = { lost_reason: 'Price', lost_notes: '' }
    // the List starts every cell of a paste in one go
    const results = await Promise.allSettled(
      rows.map((row) =>
        cells.saveCell({
          row,
          column: status,
          value: 'Lost',
          previous: row.status,
        }),
      ),
    )
    expect(asked.count).toBe(0)
    expect(results.map((r) => r.status)).toEqual([
      'rejected',
      'rejected',
      'fulfilled',
    ])
    expect(results[0].reason.message).toBe('A Lost status needs a reason')
    expect(results[0].reason.skipped).toBe(true)
    expect(saved.map((s) => s.name)).toEqual(['D-3'])
    expect(rows[0].status).toBe('Qualification')
    await tick()
    await tick()
    expect(toasts.map((t) => t.text)).toEqual(['Updated 1 cells, 2 skipped'])
    expect(toasts[0].options.action.label).toBe('Undo')
  })
})
