import {
  addActivityMenu,
  canChangeImage,
  createUpdateField,
  getImageSource,
  getAmendedCopy,
  getConflictRows,
  getLockReason,
  getLockedFields,
  getPanelQuickActions,
  getPrintViewUrl,
  getRecordTabs,
  getRecordTitle,
  getTabActivities,
  getStatusBadge,
  movePinnedToEnd,
  getStatusKind,
  getWritableChanges,
  groupConnections,
} from '@/utils/recordPage'
import { mergeFormTabs } from '@/utils/formTabs'
import { getFromRecordRows } from '@/components/GenericRecord/timeline/fromRecord'

// a doctype with no CRM code: a title, a status, a child table and a long note
const vendor = {
  name: 'Vendor',
  title_field: 'vendor_name',
  fields: [
    { fieldname: 'vendor_name', fieldtype: 'Data', label: 'Vendor Name' },
    { fieldname: 'status', fieldtype: 'Select', options: 'Active\nBlocked' },
    { fieldname: 'details', fieldtype: 'Section Break' },
    { fieldname: 'rating', fieldtype: 'Int', read_only: 1 },
    { fieldname: 'notes', fieldtype: 'Text Editor', allow_on_submit: 1 },
    { fieldname: 'items', fieldtype: 'Table', options: 'Vendor Item' },
    { fieldname: 'reference', fieldtype: 'Data', no_copy: 1 },
  ],
}
const vendorItem = {
  name: 'Vendor Item',
  fields: [
    { fieldname: 'item', fieldtype: 'Data' },
    { fieldname: 'qty', fieldtype: 'Int' },
  ],
}
const getChildMeta = (doctype) =>
  doctype === 'Vendor Item' ? vendorItem : null

const workflowMeta = {
  ...vendor,
  is_submittable: 1,
  __workflow_docs: [
    {
      doctype: 'Workflow',
      workflow_state_field: 'workflow_state',
      states: [
        { state: 'Draft', doc_status: 0, allow_edit: 'Purchase User' },
        { state: 'Approval', doc_status: 0, allow_edit: 'Purchase Manager' },
      ],
    },
  ],
}

describe('getStatusKind', () => {
  it('prefers a workflow, then docstatus, then a status Select', () => {
    expect(getStatusKind(workflowMeta)).toBe('workflow')
    expect(getStatusKind({ ...vendor, is_submittable: 1 })).toBe('docstatus')
    expect(getStatusKind(vendor)).toBe('status')
    expect(getStatusKind({ fields: [] })).toBe(null)
  })

  it('takes a Link status whose doctype gives each status a colour', () => {
    const deal = {
      fields: [
        { fieldname: 'status', fieldtype: 'Link', options: 'CRM Deal Status' },
      ],
    }
    const colored = {
      name: 'CRM Deal Status',
      fields: [{ fieldname: 'color' }],
    }
    expect(getStatusKind(deal, colored)).toBe('status')
    // no colours, a meta not loaded yet, or another doctype's meta
    expect(getStatusKind(deal, { ...colored, fields: [] })).toBe(null)
    expect(getStatusKind(deal)).toBe(null)
    expect(getStatusKind(deal, { ...colored, name: 'Other' })).toBe(null)
  })
})

describe('getRecordTitle', () => {
  it('uses the title field, else the name', () => {
    expect(getRecordTitle(vendor, { name: 'V-1', vendor_name: 'Acme' })).toBe(
      'Acme',
    )
    expect(getRecordTitle(vendor, { name: 'V-1' })).toBe('V-1')
    expect(getRecordTitle(null, null, 'V-1')).toBe('V-1')
  })
})

describe('getRecordTabs', () => {
  // a desktop's Comments tab is there, off until a page script shows it
  const names = (tabs) =>
    tabs.filter((tab) => !tab.defaultHidden).map((tab) => tab.value)

  it('leads with Details on a desktop, with comments in Activity', () => {
    expect(names(getRecordTabs({ meta: vendor }))).toEqual([
      'details',
      'activity',
      'attachments',
    ])
  })

  it('has a Comments tab on a desktop that is off by default', () => {
    const tabs = getRecordTabs({ meta: vendor }).map((tab) => ({
      ...tab,
      name: tab.label,
    }))
    const comments = tabs.find((tab) => tab.value === 'comments')
    expect(comments).toMatchObject({
      defaultHidden: true,
      action: { key: 'comment' },
    })
    expect(mergeFormTabs(tabs).map((tab) => tab.value)).not.toContain(
      'comments',
    )
    const shown = mergeFormTabs(tabs, [{ name: 'comments', show: true }])
    expect(shown.map((tab) => tab.value)).toContain('comments')
  })

  it('keeps the Comments tab, and Details after it, on a phone', () => {
    expect(names(getRecordTabs({ meta: vendor, isPhone: true }))).toEqual([
      'activity',
      'comments',
      'details',
      'attachments',
    ])
  })

  it('keeps the tabs it leaves out with withHidden, not shown', () => {
    const tabs = getRecordTabs({ meta: vendor, withHidden: true })
    const emails = tabs.find((tab) => tab.value === 'emails')
    expect(emails.condition).toBe(false)
    expect(names(tabs)).toEqual(
      expect.arrayContaining(['details', 'activity', 'attachments', 'emails']),
    )
  })

  it('adds Emails for a doctype that takes email', () => {
    const meta = {
      fields: [{ fieldname: 'email', fieldtype: 'Data', options: 'Email' }],
    }
    expect(names(getRecordTabs({ meta }))).toContain('emails')
    expect(names(getRecordTabs({ meta: { email_append_to: 1 } }))).toContain(
      'emails',
    )
  })

  it('adds Tasks and Notes when the timeline has those rows', () => {
    const activities = [{ type: 'note' }, { type: 'comment' }]
    const tabs = names(getRecordTabs({ meta: vendor, activities }))
    expect(tabs).toContain('notes')
    expect(tabs).not.toContain('tasks')
  })

  it('adds Calls, before Tasks, when the timeline has calls', () => {
    const activities = [{ type: 'task' }, { type: 'call' }, { type: 'note' }]
    expect(names(getRecordTabs({ meta: vendor, activities }))).toEqual([
      'details',
      'activity',
      'calls',
      'tasks',
      'notes',
      'attachments',
    ])
    expect(names(getRecordTabs({ meta: vendor }))).not.toContain('calls')
  })

  it('always shows Tasks and Notes where the timeline holds them, to a user who may add one', () => {
    const activityTabs = ['calls', 'tasks', 'notes']
    const tabs = (can) =>
      names(getRecordTabs({ meta: vendor, can, activityTabs }))
    expect(tabs({ task: true, note: true })).toEqual([
      'details',
      'activity',
      'tasks',
      'notes',
      'attachments',
    ])
    expect(tabs({ task: true })).not.toContain('notes')
  })

  it('waits for rows on a doctype whose timeline does not hold them', () => {
    const can = { task: true, note: true, calling: true, logCall: true }
    expect(names(getRecordTabs({ meta: vendor, can }))).toEqual([
      'details',
      'activity',
      'attachments',
    ])
    const activities = [{ type: 'task' }]
    const tasks = getRecordTabs({ meta: vendor, can, activities }).find(
      (tab) => tab.value === 'tasks',
    )
    expect(tasks.action).toMatchObject({ key: 'task' })
  })

  it('always shows Calls while calling is on and the user may log a call', () => {
    const calls = (can) =>
      names(getRecordTabs({ meta: vendor, can, activityTabs: ['calls'] }))
    expect(calls({ calling: true, logCall: true })).toContain('calls')
    expect(calls({ calling: false, logCall: true })).not.toContain('calls')
    expect(calls({ calling: true, logCall: false })).not.toContain('calls')
  })

  it("gives a tab the user may add to its action, by a quick action's key", () => {
    const meta = { email_append_to: 1 }
    const can = { task: true, note: true, calling: true, logCall: true }
    const activityTabs = ['calls', 'tasks', 'notes']
    const actions = (options) =>
      Object.fromEntries(
        getRecordTabs({ meta, can, activityTabs, ...options })
          .filter((tab) => tab.action && !tab.defaultHidden)
          .map((tab) => [tab.value, [tab.action.key, tab.action.label]]),
      )
    expect(actions({ can: { ...can, upload: true } })).toEqual({
      emails: ['email', 'New email'],
      calls: ['logCall', 'Log a call'],
      tasks: ['task', 'New task'],
      notes: ['note', 'New note'],
      attachments: ['attach', 'Upload'],
    })
    expect(actions({ isPhone: true }).comments).toEqual([
      'comment',
      'New comment',
    ])
  })

  it('keeps a tab with rows but no action when the user may not add', () => {
    const activities = [{ type: 'task' }, { type: 'call' }]
    const tabs = getRecordTabs({ meta: vendor, activities })
    expect(tabs.find((tab) => tab.value === 'tasks').action).toBeUndefined()
    expect(tabs.find((tab) => tab.value === 'calls').action).toBeUndefined()
    expect(
      tabs.find((tab) => tab.value === 'attachments').action,
    ).toBeUndefined()
    expect(tabs.find((tab) => tab.value === 'details').action).toBeUndefined()
  })

  it('adds Connections only when records link here', () => {
    const connections = [{ doctype: 'Contract', records: [] }]
    expect(names(getRecordTabs({ meta: vendor, connections }))).toContain(
      'connections',
    )
  })

  it('leaves Connections to the side panel when it has the section', () => {
    const connections = [{ doctype: 'Contract', records: [] }]
    const tabs = getRecordTabs({
      meta: vendor,
      connections,
      hasConnectionsSection: true,
    })
    expect(names(tabs)).not.toContain('connections')
  })
})

describe('addActivityMenu', () => {
  const can = {
    task: true,
    note: true,
    calling: true,
    logCall: true,
    upload: true,
  }
  const schedule = {
    label: 'Schedule event',
    icon: 'lucide-calendar-plus',
    run: () => {},
  }
  const scriptTabs = [
    { value: 'events', label: 'Events', action: schedule },
    { value: 'deals', label: 'Deals', linkedList: { doctype: 'CRM Deal' } },
    {
      value: 'quotes',
      label: 'Quotes',
      action: { label: 'Add quote', items: [schedule] },
    },
  ]
  const activityMenu = (options) => {
    const tabs = [
      ...getRecordTabs({
        meta: { email_append_to: 1 },
        can,
        activityTabs: ['calls', 'tasks', 'notes'],
        ...options,
      }),
      ...scriptTabs,
    ]
    return addActivityMenu(tabs, options).find(
      (tab) => tab.value === 'activity',
    ).action
  }

  it("lists every other tab's one action, by its short label, Comment after Email", () => {
    const action = activityMenu({})
    expect(action.label).toBe('New')
    expect(action.items.map((item) => item.label)).toEqual([
      'Email',
      'Comment',
      'Log a call',
      'Task',
      'Note',
      'Upload file',
      'Schedule event',
    ])
    expect(action.items.map((item) => item.fullLabel)).toEqual([
      'New email',
      'New comment',
      undefined,
      'New task',
      'New note',
      'Upload',
      undefined,
    ])
    expect(action.items.map((item) => item.key)).toEqual([
      'email',
      'comment',
      'logCall',
      'task',
      'note',
      'attach',
      undefined,
    ])
    expect(action.items.at(-1).run).toBe(schedule.run)
    expect(action.items[0].icon).toBe('lucide-mail')
  })

  it("lists a tab's menuItem, as WhatsApp's tab names one with no action", () => {
    const message = { label: 'WhatsApp message', run: () => {} }
    const whatsapp = { value: 'whatsapp', menuItem: message }
    const tabs = addActivityMenu([{ value: 'activity' }, whatsapp], {
      isPhone: true,
    })
    expect(tabs[0].action.items).toEqual([message])
  })

  it("takes a phone's Comment from its Comments tab", () => {
    const labels = activityMenu({ isPhone: true }).items.map(
      (item) => item.label,
    )
    expect(labels.slice(0, 3)).toEqual(['Email', 'Comment', 'Log a call'])
    expect(labels.filter((label) => label === 'Comment')).toHaveLength(1)
  })

  it('follows the tabs: an action a tab drops leaves the menu', () => {
    const labels = activityMenu({ can: { upload: false } }).items.map(
      (item) => item.label,
    )
    expect(labels).toEqual(['Email', 'Comment', 'Schedule event'])
  })

  it('leaves Activity with no action when no other tab has one', () => {
    const tabs = getRecordTabs({ meta: vendor, isPhone: true }).filter(
      (tab) => tab.value !== 'comments',
    )
    const [activity] = addActivityMenu(tabs, { isPhone: true })
    expect(activity.action).toBeUndefined()
  })
})

describe('getTabActivities', () => {
  const activities = [
    { type: 'call' },
    { type: 'task' },
    { type: 'note' },
    { type: 'comment' },
  ]
  const types = (rows) => rows.map((row) => row.type)

  it('leaves tasks out of Activity, for the Tasks tab', () => {
    const [, activity] = getRecordTabs({ meta: vendor, activities })
    expect(types(getTabActivities(activities, activity))).toEqual([
      'call',
      'note',
      'comment',
    ])
  })

  it("gives a typed tab only its type's rows", () => {
    const tabs = getRecordTabs({ meta: vendor, activities })
    const tasks = tabs.find((tab) => tab.value === 'tasks')
    const calls = tabs.find((tab) => tab.value === 'calls')
    expect(types(getTabActivities(activities, tasks))).toEqual(['task'])
    expect(types(getTabActivities(activities, calls))).toEqual(['call'])
  })

  it('shows every row in a tab with no type or hidden types', () => {
    expect(getTabActivities(activities, { value: 'custom' })).toEqual(
      activities,
    )
  })
})

describe('movePinnedToEnd', () => {
  const note = (key, pinned = 0, extra = {}) => ({
    key,
    type: 'note',
    data: { pinned },
    ...extra,
  })

  it('moves pinned rows to the newest end, each part in feed order', () => {
    const feed = [note('a'), note('b', 1), note('c'), note('d', 1)]
    expect(movePinnedToEnd(feed).map((row) => row.key)).toEqual([
      'a',
      'c',
      'b',
      'd',
    ])
  })

  it("on a deal, takes a pinned lead note out of the lead's block and leaves the rest in it", () => {
    const lead = { doctype: 'CRM Lead', name: 'CRM-LEAD-1' }
    const fromLead = (key, pinned) => note(key, pinned, { from_record: lead })
    const feed = [
      fromLead('l1', 1),
      note('d1'),
      fromLead('l2', 0),
      note('d2', 1),
    ]
    const rows = movePinnedToEnd(getFromRecordRows(feed, feed, {}))
    expect(rows.map((row) => row.key)).toEqual(['l2', 'd1', 'l1', 'd2'])
  })
})

describe('getRecordTabs Notes tab', () => {
  it('keeps pinned notes at the end it opens on', () => {
    const tabs = getRecordTabs({ meta: vendor, activities: [{ type: 'note' }] })
    expect(tabs.find((tab) => tab.value === 'notes').pinnedLast).toBe(true)
  })
})

describe('getLockReason', () => {
  const doc = { docstatus: 0, workflow_state: 'Approval' }

  it('locks without write permission, and when submitted or cancelled', () => {
    expect(getLockReason({ meta: vendor, doc, canWrite: false })).toBe(
      'read-only',
    )
    expect(
      getLockReason({ meta: vendor, doc: { docstatus: 1 }, canWrite: true }),
    ).toBe('submitted')
    expect(
      getLockReason({ meta: vendor, doc: { docstatus: 2 }, canWrite: true }),
    ).toBe('cancelled')
    expect(getLockReason({ meta: vendor, doc, canWrite: true })).toBe(null)
  })

  it("follows the workflow state's Only Allow Edit For", () => {
    const args = { meta: workflowMeta, doc, canWrite: true }
    expect(getLockReason({ ...args, roles: ['Purchase User'] })).toBe(
      'workflow',
    )
    expect(getLockReason({ ...args, roles: ['Purchase Manager'] })).toBe(null)
    // roles not loaded yet
    expect(getLockReason(args)).toBe(null)
  })
})

describe('getLockedFields', () => {
  it('locks every field of a read-only record, tables included', () => {
    expect(getLockedFields(vendor, 'read-only')).toEqual([
      'vendor_name',
      'status',
      'rating',
      'notes',
      'items',
      'reference',
    ])
  })

  it('keeps fields allowed on submit open on a submitted record', () => {
    const fieldnames = getLockedFields(vendor, 'submitted')
    expect(fieldnames).not.toContain('notes')
    expect(fieldnames).toContain('vendor_name')
  })

  it('always locks the workflow state field, and nothing else when editable', () => {
    expect(getLockedFields(workflowMeta, null)).toEqual(['workflow_state'])
    expect(getLockedFields(vendor, null)).toEqual([])
  })
})

describe('getWritableChanges', () => {
  it('sends changed fields the user may edit, never read-only or unknown ones', () => {
    const original = { name: 'V-1', vendor_name: 'Acme', rating: 3, items: [] }
    const doc = {
      ...original,
      vendor_name: 'Acme Ltd',
      // a fetch_from or a script set it on the page; the server owns it
      rating: 4,
      __onload: { x: 1 },
      items: [{ item: 'Bolt', qty: 2 }],
    }
    expect(getWritableChanges(vendor, doc, original)).toEqual({
      vendor_name: 'Acme Ltd',
      items: [{ item: 'Bolt', qty: 2 }],
    })
  })

  it('treats empty values as the same', () => {
    expect(
      getWritableChanges(vendor, { status: '' }, { status: null }),
    ).toEqual({})
  })
})

describe('getConflictRows', () => {
  const original = {
    vendor_name: 'Acme',
    status: 'Active',
    notes: 'a',
    rating: 3,
    items: [{ name: 'r1', item: 'Bolt', qty: 1, modified: '2026-11-30 10:00' }],
  }

  it('lists fields either side changed and marks clashes', () => {
    const mine = { ...original, vendor_name: 'Acme Ltd', status: 'Blocked' }
    const theirs = {
      ...original,
      vendor_name: 'Acme Inc',
      status: 'Blocked',
      notes: 'b',
    }

    const rows = getConflictRows(vendor, { original, mine, theirs })

    expect(rows.map((row) => [row.fieldname, row.clash])).toEqual([
      ['vendor_name', true],
      // both set the same value: nothing to pick
      ['status', false],
      ['notes', false],
    ])
    expect(rows[2]).toMatchObject({ isMine: false, isTheirs: true })
  })

  it('ignores child row stamps and read-only fields', () => {
    const theirs = {
      ...original,
      // their save restamped every row and recomputed a read-only field
      items: [{ ...original.items[0], modified: '2026-11-30 11:00' }],
      rating: 5,
    }
    expect(
      getConflictRows(vendor, { original, mine: original, theirs }),
    ).toEqual([])
  })
})

describe('getAmendedCopy', () => {
  it('copies a cancelled record as a draft that points back to it', () => {
    const doc = {
      doctype: 'Vendor',
      name: 'V-1',
      docstatus: 2,
      owner: 'a@example.com',
      vendor_name: 'Acme',
      reference: 'R-9',
      items: [
        { name: 'row1', doctype: 'Vendor Item', idx: 1, item: 'Bolt', qty: 2 },
      ],
    }
    const copy = getAmendedCopy(vendor, doc, getChildMeta)

    expect(copy).toMatchObject({
      doctype: 'Vendor',
      amended_from: 'V-1',
      docstatus: 0,
      vendor_name: 'Acme',
      items: [{ doctype: 'Vendor Item', item: 'Bolt', qty: 2 }],
    })
    expect(copy).not.toHaveProperty('name')
    expect(copy).not.toHaveProperty('owner')
    expect(copy).not.toHaveProperty('reference')
    expect(copy.items[0]).not.toHaveProperty('name')
  })
})

describe('groupConnections', () => {
  const getRoute = (doctype, name) =>
    doctype === 'Single Thing' ? null : { path: `/x/${name ?? ''}` }

  it('keeps get_connections groups, without bookkeeping or doctypes that do not open in CRM', () => {
    const groups = groupConnections(
      [
        {
          doctype: 'Contract',
          records: [
            { name: 'C-1', title: 'One' },
            { name: 'C-2', title: 'Two' },
          ],
          count: 2400,
          count_capped: true,
        },
        { doctype: 'Single Thing', records: [{ name: 'S' }], count: 1 },
        // Frappe's own record of a pending workflow action
        { doctype: 'Workflow Action', records: [{ name: 'w1' }] },
      ],
      getRoute,
    )

    expect(groups).toHaveLength(1)
    expect(groups[0].doctype).toBe('Contract')
    expect(groups[0].count).toBe(2400)
    expect(groups[0].countCapped).toBe(true)
    expect(groups[0].records.map((r) => r.route.path)).toEqual([
      '/x/C-1',
      '/x/C-2',
    ])
  })

  it('leaves out booking links, which the Events tab shows', () => {
    const groups = groupConnections(
      [
        { doctype: 'CRM Booking Invite', records: [{ name: 'i1' }], count: 1 },
        { doctype: 'CRM Booking', records: [{ name: 'b1' }], count: 1 },
      ],
      getRoute,
    )
    expect(groups.map((group) => group.doctype)).toEqual(['CRM Booking'])
  })

  it('names each record as the rows and peeks read it', () => {
    const [group] = groupConnections(
      [
        {
          doctype: 'Contract',
          records: [{ name: 'C-1', title: 'One' }],
          count: 1,
        },
      ],
      getRoute,
    )
    expect(group.countCapped).toBe(false)
    expect(group.records[0]).toMatchObject({
      reference_doctype: 'Contract',
      reference_docname: 'C-1',
      title: 'One',
    })
  })
})

describe('getStatusBadge', () => {
  const submittable = { ...vendor, is_submittable: 1 }

  it('shows the docstatus of a submittable record', () => {
    expect(getStatusBadge(submittable, { docstatus: 0 })).toEqual({
      label: 'Draft',
      theme: 'gray',
    })
    expect(getStatusBadge(submittable, { docstatus: 2 }).label).toBe(
      'Cancelled',
    )
  })

  it('shows the workflow state, themed by its style', () => {
    const meta = {
      ...workflowMeta,
      __workflow_docs: [
        ...workflowMeta.__workflow_docs,
        { doctype: 'Workflow State', name: 'Approval', style: 'Warning' },
      ],
    }
    expect(getStatusBadge(meta, { workflow_state: 'Approval' })).toEqual({
      label: 'Approval',
      theme: 'amber',
    })
    expect(getStatusBadge(meta, {})).toBe(null)
  })

  it('leaves a status the header can change to its picker', () => {
    const doc = { status: 'Active' }
    expect(getStatusBadge(vendor, doc)).toBe(null)
    expect(getStatusBadge(vendor, doc, { isLocked: true })).toEqual({
      label: 'Active',
      theme: 'gray',
    })
    expect(getStatusBadge({ fields: [] }, doc)).toBe(null)
  })

  it('shows a locked Link status once its doctype says it has colours', () => {
    const meta = {
      fields: [{ fieldname: 'status', fieldtype: 'Link', options: 'Stage' }],
    }
    const statusMeta = { name: 'Stage', fields: [{ fieldname: 'color' }] }
    const doc = { status: 'Won' }
    expect(getStatusBadge(meta, doc, { isLocked: true })).toBe(null)
    expect(getStatusBadge(meta, doc, { isLocked: true, statusMeta })).toEqual({
      label: 'Won',
      theme: 'gray',
    })
  })
})

describe('getPanelQuickActions', () => {
  const keys = (options) => getPanelQuickActions(options).map((a) => a.key)

  it('labels Comment first, then the icon actions', () => {
    const actions = getPanelQuickActions({
      canAttach: true,
      canPrint: true,
    })
    expect(actions.map((action) => action.key)).toEqual([
      'comment',
      'attach',
      'print',
      'copyLink',
    ])
    expect(actions.filter((action) => !action.iconOnly)).toHaveLength(1)
  })

  it('puts Email first, labelled and off by default, where the doctype takes email', () => {
    const [email, comment] = getPanelQuickActions({ canEmail: true })
    expect(email).toEqual(
      expect.objectContaining({ key: 'email', defaultHidden: true }),
    )
    expect(email.iconOnly).toBeUndefined()
    expect(comment.key).toBe('comment')
  })

  it('leaves out Attach and Print where they do not apply', () => {
    expect(keys({})).toEqual(['comment', 'copyLink'])
  })

  it('keeps New task and New note in the ⋯ menu, where the user may add one', () => {
    const actions = getPanelQuickActions({ canTask: true, canNote: true })
    expect(actions.filter((action) => action.menuOnly)).toEqual([
      expect.objectContaining({ key: 'task', label: 'New task' }),
      expect.objectContaining({ key: 'note', label: 'New note' }),
    ])
    expect(keys({ canTask: true })).toEqual(['comment', 'copyLink', 'task'])
  })

  it('opens the print view of the record', () => {
    expect(getPrintViewUrl('GR Contract', 'GRC 1/2')).toBe(
      '/printview?doctype=GR+Contract&name=GRC+1%2F2',
    )
  })
})

describe('canChangeImage', () => {
  const meta = (field) => ({
    image_field: 'logo',
    fields: [{ fieldname: 'logo', fieldtype: 'Attach Image', ...field }],
  })

  it('offers an upload for an image field the record owns', () => {
    expect(canChangeImage(meta())).toBe(true)
    expect(canChangeImage(meta(), true)).toBe(false)
    expect(canChangeImage({ fields: [] })).toBe(false)
  })

  it("offers none for an image fetched from a linked record's", () => {
    const fetched = meta({ fetch_from: 'organization.organization_logo' })
    expect(canChangeImage(fetched)).toBe(false)
  })
})

describe('getImageSource', () => {
  const meta = (field) => ({
    image_field: 'logo',
    fields: [
      {
        fieldname: 'organization',
        label: 'Organization',
        options: 'CRM Organization',
      },
      { fieldname: 'logo', fieldtype: 'Attach Image', ...field },
    ],
  })
  const fetched = meta({ fetch_from: 'organization.organization_logo' })

  it('names the record a fetched image comes from', () => {
    expect(getImageSource(fetched, { organization: 'Acme' })).toEqual({
      doctype: 'CRM Organization',
      name: 'Acme',
      linkLabel: 'Organization',
    })
  })

  it('names the link field while it is empty', () => {
    expect(getImageSource(fetched, {})).toMatchObject({
      name: null,
      linkLabel: 'Organization',
    })
  })

  it("is null for the record's own image", () => {
    expect(getImageSource(meta(), { organization: 'Acme' })).toBe(null)
    expect(getImageSource({ fields: [] }, {})).toBe(null)
  })
})

describe('createUpdateField', () => {
  // a record whose save calls back as the record page's save does
  function record(saved = true) {
    const document = {
      doc: { website: 'https://a.com', job_title: 'CEO' },
      save: {
        submit: vi.fn((_, { onSuccess, onError }) =>
          saved ? onSuccess() : onError(new Error('refused')),
        ),
      },
    }
    return document
  }

  it('sets a name to a value and saves, then calls onSaved', () => {
    const document = record()
    const onSaved = vi.fn()
    createUpdateField(document, onSaved)('job_title', 'CTO')
    expect(document.doc.job_title).toBe('CTO')
    expect(document.save.submit).toHaveBeenCalledTimes(1)
    expect(onSaved).toHaveBeenCalled()
  })

  it('clears each field of a list, as v16 did', () => {
    const document = record()
    createUpdateField(document, vi.fn())(['website', 'job_title'])
    expect(document.doc).toEqual({ website: '', job_title: '' })
  })

  it('takes an object of values', () => {
    const document = record()
    createUpdateField(document, vi.fn())({ website: 'https://b.com' })
    expect(document.doc.website).toBe('https://b.com')
  })

  it('puts the old values back when the save fails', () => {
    const document = record(false)
    const onSaved = vi.fn()
    createUpdateField(document, onSaved)(['website', 'job_title'])
    expect(document.doc).toEqual({ website: 'https://a.com', job_title: 'CEO' })
    expect(onSaved).not.toHaveBeenCalled()
  })
})
