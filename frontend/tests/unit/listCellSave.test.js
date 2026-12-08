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

function setup(rows) {
  const refreshed = []
  const scope = effectScope()
  scopes.push(scope)
  const cells = scope.run(() =>
    useListCellSave({
      doctype: 'CRM Organization',
      meta: ref({ fields: [website.field, industry.field] }),
      getRow: (name) => rows.find((row) => row.name === name),
      refreshRow: (name) => refreshed.push(name),
    }),
  )
  return { cells, refreshed }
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
})
