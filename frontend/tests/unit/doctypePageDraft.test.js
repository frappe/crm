// The DocType page's one draft (components/DoctypePage): settings changes and their save, refusal and reset; undo and redo over every part and the settings; the finder's matches; the part menu's Changed/Default lane
import { effectScope, nextTick, reactive, ref } from 'vue'

const server = { calls: [], refuse: null, metaReloads: 0 }
vi.mock('frappe-ui', () => ({
  call: vi.fn(async (method, args) => {
    server.calls.push([method.split('.').at(-1), args])
    if (server.refuse) throw { messages: [server.refuse] }
    const settings = { ...SETTINGS, ...args.values }
    if (args.property) settings[args.property] = 'app value'
    return { settings, changed: [] }
  }),
  getCachedResource: () => ({ reload: () => server.metaReloads++ }),
  createResource: () => ({}),
}))

// a Customize editor with a real layout to change: dirty while it differs from what it loaded
vi.mock('@/components/CustomizeDialog/useLayoutEditor', async () => {
  const { computed, reactive, ref } = await import('vue')
  return {
    useLayoutEditor: (part) => {
      const loaded = ref({
        sections: [{ name: 's1', columns: [{ fields: ['status'] }] }],
        tabs: [],
        fields: [{ fieldname: 'status', label: 'Status' }],
      })
      const state = reactive({
        sections: JSON.parse(JSON.stringify(loaded.value.sections)),
        tabs: [],
        fields: { status: { fieldname: 'status', label: 'Status' } },
        newFields: [],
        isReset: false,
      })
      const key = (data) =>
        JSON.stringify([
          data.sections,
          Object.values(data.fields).map((field) => field.label),
        ])
      return {
        part,
        loaded,
        state,
        selection: ref(null),
        isDirty: computed(() => key(state) !== key(loaded.value)),
        resource: { reload: vi.fn() },
        save: vi.fn(async () => {
          loaded.value = JSON.parse(
            JSON.stringify({ ...state, fields: Object.values(state.fields) }),
          )
        }),
      }
    },
  }
})

const SETTINGS = {
  naming_rule: 'Expression',
  autoname: 'DEAL-.#####',
  title_field: 'organization',
  sort_field: 'modified',
  sort_order: 'DESC',
  allow_copy: 1,
}

const { useSettingsDraft } = await import(
  '@/components/DoctypePage/settingsDraft'
)
const { usePageDraft } = await import('@/components/DoctypePage/pageDraft')
const { useDraftHistory } = await import(
  '@/components/DoctypePage/draftHistory'
)
const { getRefusedRowKey } = await import(
  '@/components/DoctypePage/settingsCatalogue'
)
const { findItems, findFieldPart } = await import(
  '@/components/DoctypePage/finderItems'
)
const { getPartOptions, isPartChanged } = await import(
  '@/components/DoctypePage/partMenu'
)
const { getNamingChange, getNamingRules, hasPattern } = await import(
  '@/components/DoctypePage/settingValues'
)

let pageResource
beforeEach(() => {
  Object.assign(server, { calls: [], refuse: null, metaReloads: 0 })
  pageResource = reactive({
    data: { settings: { ...SETTINGS }, changed: ['title_field'] },
    setData(data) {
      pageResource.data = data
    },
  })
})

const inScope = (make) => effectScope().run(make)

describe('the settings draft', () => {
  it('keeps only what differs from the saved value', () => {
    const draft = inScope(() => useSettingsDraft('CRM Deal', pageResource))
    draft.set('title_field', 'email')
    draft.set('allow_copy', 1)
    expect(draft.get('title_field')).toBe('email')
    expect(draft.changes.value).toEqual({ title_field: 'email' })
    draft.set('title_field', 'organization')
    expect(draft.isDirty.value).toBe(false)
  })

  it('saves only the changed keys, then shows the answer and reloads the meta', async () => {
    const draft = inScope(() => useSettingsDraft('CRM Deal', pageResource))
    draft.set('title_field', 'email')
    draft.set('sort_order', 'ASC')
    await draft.save()
    expect(server.calls).toEqual([
      [
        'save_doctype_settings',
        {
          doctype: 'CRM Deal',
          values: { title_field: 'email', sort_order: 'ASC' },
        },
      ],
    ])
    expect(pageResource.data.settings.title_field).toBe('email')
    expect(draft.isDirty.value).toBe(false)
    expect(server.metaReloads).toBe(1)
  })

  it('keeps a refusal and its message until one of its keys changes', async () => {
    const draft = inScope(() => useSettingsDraft('CRM Deal', pageResource))
    draft.set('autoname', 'field:nope')
    server.refuse = 'Invalid fieldname <b>nope</b> in autoname'
    await expect(draft.save()).rejects.toBeTruthy()
    expect(draft.refusal.value).toEqual({
      keys: ['autoname'],
      message: 'Invalid fieldname nope in autoname',
    })
    expect(draft.isDirty.value).toBe(true)
    draft.set('title_field', 'email')
    expect(draft.refusal.value).not.toBeNull()
    draft.set('autoname', 'field:email')
    expect(draft.refusal.value).toBeNull()
  })

  it('resets each property of a row on the server and drops it from the draft', async () => {
    const draft = inScope(() => useSettingsDraft('CRM Deal', pageResource))
    draft.set('sort_field', 'creation')
    await draft.reset(['sort_field', 'sort_order'])
    expect(
      server.calls.map(([method, args]) => [method, args.property]),
    ).toEqual([
      ['reset_doctype_setting', 'sort_field'],
      ['reset_doctype_setting', 'sort_order'],
    ])
    expect(draft.changes.value).toEqual({})
    expect(pageResource.data.settings.sort_order).toBe('app value')
  })
})

describe('the refused row', () => {
  it('is the one row changed, a row of two included', () => {
    expect(getRefusedRowKey({ keys: ['autoname'], message: 'Bad' })).toBe(
      'naming',
    )
    expect(
      getRefusedRowKey({ keys: ['naming_rule', 'autoname'], message: 'Bad' }),
    ).toBe('naming')
  })

  it('is the row the message names, else the first changed row', () => {
    const keys = ['allow_copy', 'search_fields', 'title_field']
    expect(
      getRefusedRowKey({ keys, message: 'Search field nope is not valid' }),
    ).toBe('search_fields')
    expect(getRefusedRowKey({ keys, message: 'Something went wrong' })).toBe(
      'title_field',
    )
  })
})

describe('the naming row', () => {
  it('starts a picked rule from its autoname, as Frappe’s form does', () => {
    expect(getNamingChange('By fieldname')).toEqual({
      naming_rule: 'By fieldname',
      autoname: 'field:',
    })
    expect(getNamingChange('Random').autoname).toBe('hash')
    expect(hasPattern('Random')).toBe(false)
    expect(hasPattern('Expression')).toBe(true)
  })

  it('offers Customize Form’s rules on a standard doctype, every rule on a custom one', () => {
    expect(getNamingRules('standard')).not.toContain('Autoincrement')
    expect(getNamingRules('custom')).toContain('Autoincrement')
    expect(getNamingRules('standard', 'UUID')[0]).toBe('UUID')
  })
})

describe('undo and redo', () => {
  it('steps back and forth, and a new change drops what was undone', async () => {
    const value = ref(1)
    const history = inScope(() =>
      useDraftHistory({
        read: () => value.value,
        write: (next) => (value.value = next),
        mergeWithin: 0,
      }),
    )
    value.value = 2
    await nextTick()
    value.value = 3
    await nextTick()
    await history.undo()
    expect(value.value).toBe(2)
    await history.undo()
    expect(value.value).toBe(1)
    expect(history.canUndo.value).toBe(false)
    await history.redo()
    expect(value.value).toBe(2)
    value.value = 5
    await nextTick()
    expect(history.canRedo.value).toBe(false)
    await history.undo()
    expect(value.value).toBe(2)
  })

  it('makes one step of quick changes, as typing a label', async () => {
    const value = ref('')
    const history = inScope(() =>
      useDraftHistory({
        read: () => value.value,
        write: (next) => (value.value = next),
      }),
    )
    for (const text of ['S', 'St', 'Sta']) {
      value.value = text
      await nextTick()
    }
    await history.undo()
    expect(value.value).toBe('')
    expect(history.canUndo.value).toBe(false)
  })

  it('is one stack over every part and the settings', async () => {
    const draft = inScope(() => usePageDraft('CRM Deal', pageResource))
    const details = draft.layouts.getEditor({ key: 'Details', type: 'Details' })
    const panel = draft.layouts.getEditor({
      key: 'Side Panel',
      type: 'Side Panel',
    })
    details.state.fields.status.label = 'Stage'
    await nextTick()
    await new Promise((resolve) => setTimeout(resolve, 850))
    draft.settings.set('title_field', 'email')
    await nextTick()
    await new Promise((resolve) => setTimeout(resolve, 850))
    panel.state.sections[0].columns[0].fields.push('email')
    await nextTick()
    expect(draft.layouts.changed.value).toHaveLength(2)

    await draft.history.undo()
    expect(panel.isDirty.value).toBe(false)
    expect(draft.settings.get('title_field')).toBe('email')
    await draft.history.undo()
    expect(draft.settings.isDirty.value).toBe(false)
    expect(details.state.fields.status.label).toBe('Stage')
    await draft.history.undo()
    expect(draft.isDirty.value).toBe(false)

    await draft.history.redo()
    expect(details.state.fields.status.label).toBe('Stage')
    await draft.history.redo()
    await draft.history.redo()
    expect(panel.state.sections[0].columns[0].fields).toEqual([
      'status',
      'email',
    ])
    expect(draft.settings.get('title_field')).toBe('email')
  })

  it('forgets every step on Discard and after a Save', async () => {
    const draft = inScope(() => usePageDraft('CRM Deal', pageResource))
    draft.settings.set('allow_copy', 0)
    await nextTick()
    expect(draft.history.canUndo.value).toBe(true)
    draft.discard()
    await nextTick()
    await nextTick()
    expect(draft.history.canUndo.value).toBe(false)
    draft.settings.set('allow_copy', 0)
    await nextTick()
    await draft.save()
    await nextTick()
    await nextTick()
    expect(draft.history.canUndo.value).toBe(false)
  })
})

describe('one Save', () => {
  it('saves the settings, then the parts', async () => {
    const draft = inScope(() => usePageDraft('CRM Deal', pageResource))
    const details = draft.layouts.getEditor({
      key: 'Details',
      type: 'Details',
      title: 'Details',
    })
    details.state.fields.status.label = 'Stage'
    draft.settings.set('title_field', 'email')
    const result = await draft.save()
    expect(result).toEqual({
      saved: ['Settings', 'Details'],
      failed: null,
      written: [],
    })
    expect(details.save).toHaveBeenCalled()
  })

  it('stops at a refused setting: no part is saved', async () => {
    const draft = inScope(() => usePageDraft('CRM Deal', pageResource))
    const details = draft.layouts.getEditor({ key: 'Details', type: 'Details' })
    details.state.fields.status.label = 'Stage'
    draft.settings.set('autoname', 'field:nope')
    server.refuse = 'Invalid fieldname nope in autoname'
    const { saved, failed } = await draft.save()
    expect(saved).toEqual([])
    expect(failed.settings).toBe(true)
    expect(details.save).not.toHaveBeenCalled()
    expect(draft.isDirty.value).toBe(true)
  })
})

describe('the finder', () => {
  const META = {
    fields: [
      { fieldname: 'organization', label: 'Organization', fieldtype: 'Link' },
      { fieldname: 'job_title', label: 'Job Title', fieldtype: 'Data' },
      { fieldname: 'sb1', label: 'Title Section', fieldtype: 'Section Break' },
    ],
  }
  const ROWS = {
    fields: [{ fieldname: 'title', label: 'Title', fieldtype: 'Data' }],
  }
  const sources = {
    kind: 'regular',
    doctypes: [
      { meta: META },
      { meta: ROWS, partKey: 'Grid Row:CRM Products', place: 'Products rows' },
    ],
  }

  it('finds fields of every part and settings, each with where it is', () => {
    const { fields, settings } = findItems('title', sources)
    expect(fields.map((item) => [item.label, item.suffix])).toEqual([
      ['Job Title', 'Data'],
      ['Title', 'Products rows'],
    ])
    expect(fields[1].partKey).toBe('Grid Row:CRM Products')
    expect(settings.map((item) => [item.label, item.suffix])).toEqual([
      ['Title', 'What a record shows'],
      ['Links show the title, not the ID', 'What a record shows'],
    ])
  })

  it('finds a setting by the name desk gives it', () => {
    const { settings } = findItems('track seen', sources)
    expect(settings.map((item) => [item.label, item.suffix])).toEqual([
      ['Show unread records in bold', 'History'],
    ])
  })

  it('lists at most five of each, and only the rows the kind has', () => {
    const many = {
      kind: 'regular',
      doctypes: [
        {
          meta: {
            fields: Array.from({ length: 9 }, (_, n) => ({
              fieldname: `f${n}`,
              label: `Field ${n}`,
              fieldtype: 'Data',
            })),
          },
        },
      ],
    }
    expect(findItems('field', many).fields).toHaveLength(5)
    expect(findItems('in the background', sources).settings).toEqual([])
    expect(
      findItems('in the background', { ...sources, kind: 'submittable' })
        .settings,
    ).toHaveLength(1)
  })

  it('opens a field in the part that places it', () => {
    const editor = (key, fields) => ({
      part: { key },
      state: { sections: [{ columns: [{ fields }] }] },
    })
    const editors = [
      editor('Details', ['status']),
      editor('Quick Entry', ['email']),
    ]
    expect(findFieldPart('status', editors, 'Quick Entry', 'Details')).toBe(
      'Details',
    )
    expect(findFieldPart('email', editors, 'Quick Entry', 'Details')).toBe(
      'Quick Entry',
    )
    expect(findFieldPart('phone', editors, 'Side Panel', 'Details')).toBe(
      'Details',
    )
  })
})

describe('the part menu lane', () => {
  const groups = [
    {
      group: 'Record page',
      parts: [
        { key: 'Details', type: 'Details', label: 'Details' },
        { key: 'Side Panel', type: 'Side Panel', label: 'Side panel' },
      ],
    },
    {
      group: 'Table rows',
      parts: [
        {
          key: 'Grid Row:CRM Products',
          type: 'Grid Row',
          doctype: 'CRM Products',
          label: 'Products',
        },
      ],
    },
  ]
  const layoutParts = {
    changed: ['Side Panel'],
    tables: [{ doctype: 'CRM Products', changed: true }],
  }
  const lanes = (standing, parts = layoutParts) =>
    getPartOptions({
      groups,
      currentKey: 'Details',
      partTitle: 'Details',
      standing,
      layoutParts: parts,
      openPart: () => {},
      resetPart: () => {},
    })
      .slice(0, 2)
      .flatMap((group) =>
        group.options.map((option) => option.slots.suffix()?.children || ''),
      )

  it('says Changed or Default for each part of a standard doctype', () => {
    expect(lanes('standard')).toEqual(['Default', 'Changed', 'Changed'])
    expect(isPartChanged(groups[0].parts[0], layoutParts)).toBe(false)
  })

  it('stays empty on a custom or core doctype, and before the answer', () => {
    expect(lanes('custom')).toEqual(['', '', ''])
    expect(lanes('standard', null)).toEqual(['', '', ''])
  })
})
