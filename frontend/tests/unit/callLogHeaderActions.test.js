// A call log's actions as named header items (crm_call_log/record.js): when
// each shows and what it runs, Create Lead on the action engine, a site
// script's hooks and limits on it, where the record dialog draws them
// (utils/recordBody), and old-format scripts' onCreateLead. The list row's
// Create Lead (list.js) is the same declaration, run with the row, with the
// same limits.
const call = vi.hoisted(() => vi.fn())
const toast = vi.hoisted(() => ({ error: vi.fn(), success: vi.fn() }))
vi.mock('frappe-ui', async (importOriginal) => ({
  ...(await importOriginal()),
  call,
  toast,
}))
const openActionForm = vi.hoisted(() => vi.fn())
vi.mock('@/utils/actionForm', () => ({ openActionForm }))
const telephony = vi.hoisted(() => ({ on: true }))
vi.mock('@/composables/telephony', () => ({
  callEnabled: {
    get value() {
      return telephony.on
    },
  },
  defaultCallingMedium: { value: null },
  useTelephony: () => ({ isEnabled: () => true }),
}))
// the call log's useDocument: its write permission and old-format controllers
const record = vi.hoisted(() => ({ write: true, controllers: [] }))
vi.mock('@/data/document', () => ({
  useDocument: () => ({
    permissions: { data: { permissions: { write: record.write } } },
    getControllers: () => record.controllers,
    triggerOnCreateLead: async (...args) => {
      for (const controller of record.controllers)
        await controller.onCreateLead?.(...args)
    },
  }),
}))
const body = vi.hoisted(() => ({ data: null, reload: vi.fn() }))
vi.mock('@/data/recordBodyData', () => ({
  getRecordBodyData: () => body.data,
  reloadRecordBody: body.reload,
}))
vi.mock('@/stores/statuses', () => ({
  statusesStore: () => ({ leadStatuses: { data: [{ name: 'New' }] } }),
}))
const commands = vi.hoisted(() => ({
  makeCall: vi.fn(),
  addLinked: vi.fn(),
  followUp: vi.fn(),
}))
vi.mock('@/stores/global', () => ({
  globalStore: () => ({ makeCall: commands.makeCall }),
}))
vi.mock('@/utils/recordDialog', () => ({ createInDialog: commands.addLinked }))
vi.mock('@/composables/followUp', () => ({
  openFollowUpForm: commands.followUp,
}))
vi.mock('@pages/doctypes/crm_call_log/CallSummary.vue', () => ({
  default: {},
}))
vi.mock('@/stores/users', () => ({
  usersStore: () => ({ getUser: () => ({}) }),
}))

const { default: recordFile } = await import(
  '@pages/doctypes/crm_call_log/record.js'
)
const { default: listFile } = await import(
  '@pages/doctypes/crm_call_log/list.js'
)
const { runOnCreateLead } = await import(
  '@pages/doctypes/crm_call_log/callCommands'
)
const { mergeAction } = await import('@/pageScripts/actions')
const { runPageAction } = await import('@/pageScripts/items')
const { placeHeaderItems, withoutPlacedItems, getBodyButtons } = await import(
  '@/utils/recordBody'
)

const header = recordFile.header
const NAMES = [
  'call_back',
  'call_again',
  'create_lead',
  'add_note',
  'add_task',
  'add_follow_up',
  'download_recording',
]

function makePage(doc = {}) {
  return {
    doctype: 'CRM Call Log',
    doc: { name: 'CALL-1', type: 'Incoming', status: 'No Answer', ...doc },
    user: { name: 'ann@example.com' },
    call: vi.fn(async () => 'CRM-LEAD-1'),
    reload: vi.fn(),
    open: vi.fn(),
    dialog: { confirm: vi.fn(async () => true) },
  }
}

const shown = (page) => NAMES.filter((name) => !header[name].hidden(page))

// the form opens, the user submits what it holds
function submitForm(changes = {}) {
  openActionForm.mockImplementation(async ({ values, submit }) => ({
    result: await submit({ ...values, ...changes }, {}),
  }))
}

beforeEach(() => {
  telephony.on = true
  record.write = true
  record.controllers = []
  body.data = null
  body.reload.mockReset()
  call.mockReset()
  openActionForm.mockReset()
  Object.values(commands).forEach((fn) => fn.mockReset())
})

describe('the call log header items', () => {
  it('names every action the summary shows, in its order', () => {
    expect(Object.keys(header)).toEqual(NAMES)
    expect(recordFile.body.header).toEqual({
      primary: ['call_back', 'call_again'],
      buttons: ['create_lead'],
      menu: ['add_note', 'add_task', 'add_follow_up', 'download_recording'],
    })
  })

  it.each([
    [
      'a missed incoming call',
      { type: 'Incoming', status: 'No Answer' },
      ['call_back', 'create_lead', 'add_note', 'add_task'],
    ],
    [
      'an answered incoming call with a recording',
      { type: 'Incoming', status: 'Completed', recording_url: '/r.wav' },
      [
        'call_back',
        'create_lead',
        'add_note',
        'add_task',
        'download_recording',
      ],
    ],
    [
      'an unanswered outgoing call',
      { type: 'Outgoing', status: 'Busy' },
      ['call_again', 'create_lead', 'add_note', 'add_task', 'add_follow_up'],
    ],
    [
      'a call linked to a lead',
      {
        type: 'Outgoing',
        status: 'Completed',
        reference_doctype: 'CRM Lead',
        reference_docname: 'L1',
      },
      ['call_again', 'add_note', 'add_task'],
    ],
    [
      'a call still ringing',
      { type: 'Outgoing', status: 'Ringing' },
      ['create_lead', 'add_note', 'add_task'],
    ],
  ])('shows on %s: %s', (_, doc, names) => {
    expect(shown(makePage(doc))).toEqual(names)
  })

  it('makes a missed call back the solid button, no other', () => {
    expect(header.call_back.primary(makePage())).toBe(true)
    const answered = makePage({ status: 'Completed' })
    expect(header.call_back.primary(answered)).toBe(false)
  })

  it('offers no call without Twilio or Exotel, and no writes to a reader', () => {
    telephony.on = false
    record.write = false
    expect(shown(makePage({ recording_url: '/r.wav' }))).toEqual([
      'download_recording',
    ])
  })

  it('calls the other party back', () => {
    header.call_back.run(makePage({ from: '+911' }))
    header.call_again.run(
      makePage({ type: 'Outgoing', from: '+910', to: '+912' }),
    )
    expect(commands.makeCall.mock.calls.map(([number]) => number)).toEqual([
      '+911',
      '+912',
    ])
  })

  it("links a note or task to the call's lead, from the loaded summary", () => {
    body.data = { reference: { doctype: 'CRM Deal', name: 'D1' } }
    header.add_note.run(makePage())
    header.add_task.run(makePage())
    expect(
      commands.addLinked.mock.calls.map((args) => args.slice(0, 2)),
    ).toEqual([
      ['FCRM Note', { reference_doctype: 'CRM Deal', reference_docname: 'D1' }],
      ['CRM Task', { reference_doctype: 'CRM Deal', reference_docname: 'D1' }],
    ])
  })
})

describe('Create Lead', () => {
  const crm = (page = makePage()) => ({
    item: header.create_lead,
    page,
    report: vi.fn(),
    path: 'header.create_lead',
  })

  it('fills the form from the call, sends it with the call, then opens the lead', async () => {
    const page = makePage({ type: 'Outgoing', from: '+910', to: '+912' })
    submitForm({ first_name: 'Sanjay' })
    await runPageAction(mergeAction([crm(page)]))
    const [{ form, values }] = openActionForm.mock.calls[0]
    expect(form).toEqual({ doctype: 'CRM Lead', layout: 'Quick Entry' })
    expect(values).toEqual({
      mobile_no: '+912',
      lead_owner: 'ann@example.com',
      status: 'New',
    })
    expect(page.call).toHaveBeenCalledWith(
      'crm.fcrm.doctype.crm_call_log.crm_call_log.create_lead_from_call_log',
      {
        call_log: 'CALL-1',
        lead_details: { ...values, first_name: 'Sanjay' },
      },
    )
    // the record reloads (create_lead hides), then the summary, then the lead opens
    expect(page.reload).toHaveBeenCalled()
    expect(body.reload).toHaveBeenCalledWith('CRM Call Log', 'CALL-1')
    expect(page.open).toHaveBeenCalledWith('CRM Lead', 'CRM-LEAD-1')
  })

  it("runs a site script's defaults, beforeRun and afterRun after CRM's", async () => {
    const page = makePage()
    const order = []
    const site = {
      item: {
        defaults: () => ({ source: 'Phone Call', first_name: 'Caller' }),
        beforeRun: (_, values) => order.push(`before ${values.first_name}`),
        afterRun: (_, lead) => order.push(`after ${lead}`),
      },
      page,
      report: vi.fn(),
      path: 'header.create_lead',
    }
    submitForm()
    await runPageAction(mergeAction([crm(page), site]))
    expect(openActionForm.mock.calls[0][0].values).toMatchObject({
      lead_owner: 'ann@example.com',
      source: 'Phone Call',
      first_name: 'Caller',
    })
    expect(order).toEqual(['before Caller', 'after CRM-LEAD-1'])
  })

  it('stops at a site beforeRun: nothing is created and the form stays open', async () => {
    const page = makePage()
    const stop = new Error('Pick a real name')
    const site = {
      item: {
        beforeRun: () => {
          throw stop
        },
      },
      page,
      report: vi.fn(),
      path: 'header.create_lead',
    }
    let thrown
    openActionForm.mockImplementation(async ({ values, submit }) => {
      thrown = await submit(values, {}).catch((error) => error)
      return null
    })
    await runPageAction(mergeAction([crm(page), site]))
    expect(thrown).toBe(stop)
    expect(page.call).not.toHaveBeenCalled()
    expect(page.open).not.toHaveBeenCalled()
  })
})

describe("a list row's Create Lead", () => {
  const ROW = {
    name: 'CALL-7',
    type: 'Incoming',
    status: 'No Answer',
    from: '+917',
    to: '+911',
  }
  const listPage = () => ({ ...makePage(), doc: undefined })
  const layer = (item, page) => ({
    item,
    page,
    report: vi.fn(),
    path: 'rowActions.create_lead',
  })
  const target = (row) => ({ args: [row], callArgs: { name: row.name } })

  it("is the record's own action, not a copy", () => {
    expect(listFile.rowActions.create_lead).toBe(header.create_lead)
  })

  it('shows on a row whose number belongs to no lead or deal', () => {
    const { hidden } = listFile.rowActions.create_lead
    expect(hidden(listPage(), ROW)).toBe(false)
    expect(hidden(listPage(), { ...ROW, _reference: 'CRM-LEAD-2' })).toBe(true)
  })

  it('fills the form from the row, sends it with the row, then opens the lead', async () => {
    const page = listPage()
    submitForm({ first_name: 'Sanjay' })
    await runPageAction(
      mergeAction([layer(listFile.rowActions.create_lead, page)]),
      { target: target(ROW) },
    )
    const [{ form, values }] = openActionForm.mock.calls[0]
    expect(form).toEqual({ doctype: 'CRM Lead', layout: 'Quick Entry' })
    expect(values).toEqual({
      mobile_no: '+917',
      lead_owner: 'ann@example.com',
      status: 'New',
    })
    expect(page.call).toHaveBeenCalledWith(
      'crm.fcrm.doctype.crm_call_log.crm_call_log.create_lead_from_call_log',
      { call_log: 'CALL-7', lead_details: { ...values, first_name: 'Sanjay' } },
    )
    // the list reloads its rows; no record summary is open to reload
    expect(page.reload).toHaveBeenCalled()
    expect(body.reload).not.toHaveBeenCalled()
    expect(page.open).toHaveBeenCalledWith('CRM Lead', 'CRM-LEAD-1')
  })

  it("runs a List site script's hooks with the row, after CRM's", async () => {
    const page = listPage()
    const order = []
    const site = layer(
      {
        defaults: (_, row) => ({ first_name: `Caller ${row.from}` }),
        beforeRun: (_, row, values) =>
          order.push(`before ${row.name} ${values.first_name}`),
        afterRun: (_, row, lead) => order.push(`after ${row.name} ${lead}`),
      },
      page,
    )
    submitForm()
    await runPageAction(
      mergeAction([layer(listFile.rowActions.create_lead, page), site]),
      { target: target(ROW) },
    )
    expect(openActionForm.mock.calls[0][0].values).toMatchObject({
      mobile_no: '+917',
      first_name: 'Caller +917',
    })
    expect(order).toEqual([
      'before CALL-7 Caller +917',
      'after CALL-7 CRM-LEAD-1',
    ])
  })

  it("runs an old-format onCreateLead with the row's call", async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    class CRMCallLogRow {
      onCreateLead(log, details) {
        details.last_name = `from ${log.name}`
      }
    }
    record.controllers = [new CRMCallLogRow()]
    const page = listPage()
    submitForm({ first_name: 'S' })
    await runPageAction(
      mergeAction([layer(listFile.rowActions.create_lead, page)]),
      { target: target(ROW) },
    )
    expect(page.call.mock.calls[0][1].lead_details.last_name).toBe(
      'from CALL-7',
    )
    warn.mockRestore()
  })

  it('calls back from the row', () => {
    listFile.rowActions.call_back.run(listPage(), ROW)
    expect(commands.makeCall).toHaveBeenCalledWith('+917', null)
  })
})

describe("an old-format script's onCreateLead", () => {
  it('still runs, may change the values, and warns once', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    class CRMCallLog {
      onCreateLead(log, details, close) {
        details.last_name = `from ${log.name} ${log.contact.full_name}`
        close()
      }
    }
    record.controllers = [new CRMCallLog()]
    body.data = { contact: { full_name: 'Sanjay' } }
    const page = makePage()
    submitForm({ first_name: 'S' })
    await runPageAction(
      mergeAction([
        {
          item: header.create_lead,
          page,
          report: vi.fn(),
          path: 'header.create_lead',
        },
      ]),
    )
    expect(page.call.mock.calls[0][1].lead_details.last_name).toBe(
      'from CALL-1 Sanjay',
    )
    await runOnCreateLead({ name: 'CALL-1', contact: { full_name: 'S' } }, {})
    expect(warn).toHaveBeenCalledTimes(1)
    expect(warn.mock.calls[0][0]).toContain('onCreateLead')
    expect(warn.mock.calls[0][0]).toContain('deprecated')
    warn.mockRestore()
  })

  it('does nothing and warns nothing without one', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    const details = {}
    await runOnCreateLead({ name: 'CALL-1' }, details)
    expect(details).toEqual({})
    expect(warn).not.toHaveBeenCalled()
    warn.mockRestore()
  })
})

describe('where a body places header items (utils/recordBody)', () => {
  const places = recordFile.body.header
  const item = (name, extra = {}) => ({
    name,
    label: name,
    icon: 'i',
    onClick: () => name,
    ...extra,
  })
  // the merged header items: a site script hid add_task, relabelled
  // call_back and moved add_follow_up first; a site action of its own
  const items = [
    item('add_follow_up'),
    item('call_back', { label: 'Ring back', primary: true }),
    item('create_lead'),
    item('add_note'),
    item('site_action'),
  ]

  it('draws the main button, the buttons and ⋯ items as the summary did', () => {
    const header = placeHeaderItems({ title: 'Incoming Call' }, items, places)
    expect(header.title).toBe('Incoming Call')
    expect(header.primary).toMatchObject({ label: 'Ring back', solid: true })
    expect(header.buttons.map((button) => button.name)).toEqual(['create_lead'])
    // in the merged order: a site script's order applies within ⋯
    expect(header.menu.map((button) => button.name)).toEqual([
      'add_follow_up',
      'add_note',
    ])
    expect(getBodyButtons(header).header.map((b) => b.name)).toEqual([
      'create_lead',
      'call_back',
    ])
  })

  it('holds the ⋯ items until the body has its data', () => {
    const header = placeHeaderItems({}, items, places, { hasData: false })
    expect(header.menu).toEqual([])
    expect(header.buttons).toHaveLength(1)
  })

  it("leaves the placed items out of the dialog's own lanes, not a site's action", () => {
    expect(withoutPlacedItems(items, places).map((i) => i.name)).toEqual([
      'site_action',
    ])
    expect(withoutPlacedItems(items, undefined)).toBe(items)
    expect(placeHeaderItems({ title: 'x' }, items, undefined)).toEqual({
      title: 'x',
    })
  })
})

describe('the checker on a site script for the call log', async () => {
  const { default: schemaJson } = await import(
    '../../../crm/page_scripts/schema.json'
  )
  const { PageSchema } = await import('@/pageScripts/core/schema')
  const { validateDefinition } = await import('@/pageScripts/core/validate')
  const schema = new PageSchema(schemaJson, { page: 'generic' })

  function check(definition) {
    const problems = []
    validateDefinition(definition, schema, {
      report: (p) => problems.push(p),
      doctype: 'CRM Call Log',
      knownNames: { fields: ['type', 'from'], added: { header: NAMES } },
    })
    return problems
  }

  it('lets a site hide, relabel, order and hook the call actions', () => {
    expect(
      check({
        header: {
          add_task: { hidden: true },
          call_back: { label: 'Ring back', icon: 'lucide-phone-call' },
          create_lead: {
            defaults: () => ({}),
            beforeRun: () => {},
            afterRun: () => {},
          },
        },
        order: { header: ['add_follow_up'] },
      }),
    ).toEqual([])
  })

  it("limits CRM's row actions as its header actions; a site's own row action is free", () => {
    const list = new PageSchema(schemaJson, { view: 'List' })
    const problems = []
    validateDefinition(
      {
        rowActions: {
          create_lead: {
            label: 'Make lead',
            hidden: () => false,
            defaults: () => ({}),
            beforeRun: () => {},
            afterRun: () => {},
            run: 'x.y',
            args: () => ({}),
            form: { doctype: 'CRM Deal' },
          },
          copy_number: { label: 'Copy number', run: () => {} },
        },
      },
      list,
      {
        report: (p) => problems.push(p),
        doctype: 'CRM Call Log',
        knownNames: {
          fields: ['type', 'from'],
          added: { rowActions: ['call_back', 'call_again', 'create_lead'] },
        },
      },
    )
    expect(problems.map((p) => [p.path, p.code, p.level])).toEqual([
      ['rowActions.create_lead.run', 'not_patchable', 'error'],
      ['rowActions.create_lead.args', 'not_patchable', 'error'],
      ['rowActions.create_lead.form', 'not_patchable', 'error'],
    ])
  })

  it('refuses run, args and form on Create Lead', () => {
    const problems = check({
      header: {
        create_lead: { run: 'x.y', args: () => ({}), form: { doctype: 'X' } },
      },
    })
    expect(problems.map((p) => [p.path, p.code])).toEqual([
      ['header.create_lead.run', 'not_patchable'],
      ['header.create_lead.args', 'not_patchable'],
      ['header.create_lead.form', 'not_patchable'],
    ])
  })
})
