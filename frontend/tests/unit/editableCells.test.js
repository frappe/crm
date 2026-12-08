import {
  canFilterBy,
  getCellText,
  getEditableColumns,
  dependsOnRecord,
  isEditableOn,
  isFieldEditable,
  isFieldRequired,
  isRequiredOn,
} from '@/utils/editableCells'

const field = (fieldtype, extra = {}) => ({
  fieldname: 'x',
  fieldtype,
  ...extra,
})

describe('editable cells', () => {
  it('edits the fieldtypes the field kit edits inline', () => {
    for (const fieldtype of [
      'Data',
      'Select',
      'Link',
      'Date',
      'Currency',
      'Check',
    ]) {
      expect(isFieldEditable(field(fieldtype))).toBe(true)
    }
    for (const fieldtype of [
      'Text Editor',
      'Table',
      'Attach',
      'Dynamic Link',
    ]) {
      expect(isFieldEditable(field(fieldtype))).toBe(false)
    }
    expect(isFieldEditable(undefined)).toBe(false)
    // Convert to Deal sets a lead's converted; the list never types it
    const converted = {
      fieldname: 'converted',
      fieldtype: 'Check',
      parent: 'CRM Lead',
    }
    expect(isFieldEditable(converted)).toBe(false)
    expect(isFieldEditable({ ...converted, parent: 'CRM Deal' })).toBe(true)
  })

  it('keeps read-only, fetched, virtual, set-once and higher-level fields read-only', () => {
    expect(isFieldEditable(field('Data', { read_only: 1 }))).toBe(false)
    expect(isFieldEditable(field('Data', { fetch_from: 'org.name' }))).toBe(
      false,
    )
    expect(isFieldEditable(field('Data', { is_virtual: 1 }))).toBe(false)
    expect(isFieldEditable(field('Data', { set_only_once: 1 }))).toBe(false)
    expect(isFieldEditable(field('Data', { permlevel: 1 }))).toBe(false)
  })

  const meta = {
    fields: [
      { fieldname: 'status', fieldtype: 'Select' },
      { fieldname: 'amount', fieldtype: 'Currency' },
      { fieldname: 'notes', fieldtype: 'Data', allow_on_submit: 1 },
      { fieldname: 'state', fieldtype: 'Link' },
    ],
  }
  const amount = field('Currency', {
    fieldname: 'amount',
    read_only_depends_on: "eval:doc.status=='Won'",
  })

  it('applies read_only_depends_on on the record', () => {
    expect(isEditableOn(amount, { doc: { status: 'Open' }, meta })).toBe(true)
    expect(isEditableOn(amount, { doc: { status: 'Won' }, meta })).toBe(false)
  })

  it("lets a page script's read_only win over read_only_depends_on", () => {
    const scriptOpen = { amount: { read_only: false } }
    const scriptLocked = { amount: { read_only: true } }
    expect(
      isEditableOn(amount, {
        doc: { status: 'Won' },
        meta,
        overrides: scriptOpen,
      }),
    ).toBe(true)
    expect(
      isEditableOn(amount, {
        doc: { status: 'Open' },
        meta,
        overrides: scriptLocked,
      }),
    ).toBe(false)
  })

  it('locks a submitted record but for allow_on_submit fields, and a cancelled one whole', () => {
    const notes = field('Data', { fieldname: 'notes', allow_on_submit: 1 })
    const plain = field('Currency', { fieldname: 'amount' })
    expect(isEditableOn(plain, { doc: { docstatus: 1 }, meta })).toBe(false)
    expect(isEditableOn(notes, { doc: { docstatus: 1 }, meta })).toBe(true)
    expect(isEditableOn(notes, { doc: { docstatus: 2 }, meta })).toBe(false)
    expect(isEditableOn(plain, { doc: { docstatus: 0 }, meta })).toBe(true)
  })

  it("locks the workflow state field, and every field a state keeps from the user's roles", () => {
    const workflow = {
      doctype: 'Workflow',
      workflow_state_field: 'state',
      states: [{ state: 'Approved', allow_edit: 'Sales Manager' }],
    }
    const withWorkflow = { ...meta, __workflow_docs: [workflow] }
    const state = field('Link', { fieldname: 'state' })
    const plain = field('Currency', { fieldname: 'amount' })
    const approved = { doc: { state: 'Approved' }, meta: withWorkflow }
    expect(isEditableOn(state, { doc: {}, meta: withWorkflow })).toBe(false)
    expect(isEditableOn(plain, { ...approved, roles: ['Sales User'] })).toBe(
      false,
    )
    expect(isEditableOn(plain, { ...approved, roles: ['Sales Manager'] })).toBe(
      true,
    )
  })

  it('requires a field by reqd, a page script or mandatory_depends_on', () => {
    const lost = field('Data', {
      fieldname: 'lost_reason',
      mandatory_depends_on: "eval:doc.status=='Lost'",
    })
    expect(isRequiredOn(lost, { doc: { status: 'Lost' } })).toBe(true)
    expect(isRequiredOn(lost, { doc: { status: 'Open' } })).toBe(false)
    const reqd = field('Data', { reqd: 1 })
    expect(isRequiredOn(reqd, { overrides: { x: { reqd: false } } })).toBe(
      false,
    )
    expect(
      isRequiredOn(field('Data'), { overrides: { x: { reqd: true } } }),
    ).toBe(true)
    expect(isFieldRequired(lost)).toBe(true)
    expect(isFieldRequired(field('Data'))).toBe(false)
  })

  it('needs the record for a depends-on rule', () => {
    expect(dependsOnRecord(amount)).toBe(true)
    expect(dependsOnRecord(field('Data'))).toBe(false)
  })

  it('gives each column its field, editability, and the open button on the first', () => {
    const meta = {
      fields: [
        { fieldname: 'title', fieldtype: 'Data' },
        { fieldname: 'email', fieldtype: 'Data', read_only: 1 },
      ],
    }
    const columns = getEditableColumns(
      [
        { fieldname: 'title' },
        { fieldname: 'email' },
        { fieldname: '_assign' },
      ],
      meta,
    )
    expect(columns.map((c) => [c.fieldname, c.editable, c.opensRow])).toEqual([
      ['title', true, true],
      ['email', false, false],
      ['_assign', false, false],
    ])
    expect(columns[0].field).toBe(meta.fields[0])
    expect(columns[2].field).toBeUndefined()
  })

  it('copies a value as text', () => {
    expect(getCellText(null)).toBe('')
    expect(getCellText(12.5)).toBe('12.5')
    expect(getCellText(['a'])).toBe('["a"]')
  })

  it('filters by values except timestamps and JSON list columns', () => {
    expect(canFilterBy({ key: 'status', type: 'Select' })).toBe(true)
    expect(canFilterBy({ key: 'modified', type: 'Datetime' })).toBe(false)
    expect(canFilterBy({ key: '_user_tags', type: 'Text' })).toBe(false)
    // an assignee's cell filters by the person clicked
    expect(canFilterBy({ key: '_assign', type: 'Text' })).toBe(true)
  })
})
