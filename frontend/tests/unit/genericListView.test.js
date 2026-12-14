import {
  getBareLikeCondition,
  getCrmColumns,
  getExtraFields,
  getFilterDict,
  getFilterQuery,
  getGroupByField,
  getKanbanData,
  getKanbanSettingsColumns,
  getLatestOnlyFetcher,
  getListScriptSources,
  getPagedListFetcher,
  getQueryFilters,
  getQuickFilterFields,
  getResponseState,
  getSaveViewArgs,
  getSavedViewState,
  getSettingsColumns,
  getStoredPageSize,
  getWireFilters,
  mergeKanbanColumns,
  resolveCurrentUser,
  storePageSize,
  getLikedFilter,
  hasLikedFilter,
  isSameFilter,
} from '@/utils/genericListView'

const fields = [
  { fieldname: 'active', fieldtype: 'Check', label: 'Active' },
  {
    fieldname: 'kind',
    fieldtype: 'Select',
    label: 'Kind',
    options: 'Small\nLarge',
  },
  {
    fieldname: 'vendor',
    fieldtype: 'Link',
    label: 'Vendor',
    options: 'Supplier',
  },
]

describe('generic list filters', () => {
  it('turns wire triples into the CRM filter dict', () => {
    const wire = [
      ['kind', '=', 'Small'],
      ['active', '=', true],
      ['title', 'LIKE', '%pump%'],
      ['amount', '>', 100],
    ]
    expect(getFilterDict(wire)).toEqual({
      kind: 'Small',
      active: 1,
      title: ['LIKE', '%pump%'],
      amount: ['>', 100],
    })
  })

  it('turns the CRM filter dict back into wire triples', () => {
    const filters = {
      kind: 'Small',
      active: 1,
      title: ['like', '%pump%'],
      vendor: ['IN', ['A', 'B']],
      owner: ['equals', '@me'],
    }
    expect(getWireFilters(filters, fields)).toEqual([
      ['kind', '=', 'Small'],
      ['active', '=', true],
      ['title', 'LIKE', '%pump%'],
      ['vendor', 'in', ['A', 'B']],
      ['owner', '=', '@me'],
    ])
  })

  it('shows a like value without its % signs', () => {
    const condition = { fieldname: 'title', operator: 'like', value: '%pump%' }
    expect(getBareLikeCondition(condition).value).toBe('pump')
    const equals = { fieldname: 'title', operator: 'equals', value: '%x%' }
    expect(getBareLikeCondition(equals)).toBe(equals)
  })

  it('keeps standard view filters in the URL query and reads them back', () => {
    const filters = { kind: 'Small', amount: ['>', 100], active: 1 }
    const query = getFilterQuery(filters)
    expect(query).toEqual({ kind: 'Small', amount: '[">",100]', active: '1' })
    expect(getQueryFilters({ ...query, view: 'x' })).toEqual({
      kind: 'Small',
      amount: ['>', 100],
      active: '1',
    })
  })

  it('puts the user in place of @me', () => {
    const filters = { owner: '@me', _assign: ['LIKE', '%@me%'] }
    expect(resolveCurrentUser(filters, 'a@b.c')).toEqual({
      owner: 'a@b.c',
      _assign: ['LIKE', '%a@b.c%'],
    })
  })
})

describe('generic list view state', () => {
  it('seeds from a saved view, leaving empty settings to the server', () => {
    const saved = {
      filters: '{"kind": "Small"}',
      order_by: 'title asc',
      columns: '[]',
      group_by_field: 'kind',
      kanban_columns: '[{"name": "Small"}]',
      kanban_fields: '',
    }
    expect(getSavedViewState(saved)).toEqual({
      filters: { kind: 'Small' },
      orderBy: 'title asc',
      columns: null,
      groupByField: 'kind',
      columnField: null,
      titleField: null,
      cardFields: null,
      kanbanColumns: [{ name: 'Small' }],
      groupBySettings: null,
    })
    expect(getSavedViewState(null)).toEqual({})
  })

  it('reads the Breakdown setup a view saved', () => {
    const grouping = { fields: ['kind'], aggregates: [{ function: 'count' }] }
    const saved = { group_by_settings: JSON.stringify(grouping) }
    expect(getSavedViewState(saved).groupBySettings).toEqual(grouping)
  })

  it('ignores saved columns when the view loads the default ones', () => {
    const saved = { columns: '[{"key": "name"}]', load_default_columns: 1 }
    expect(getSavedViewState(saved).columns).toBeNull()
  })

  it('takes the defaults the server picked from a response', () => {
    const list = {
      columns: [{ key: 'name', label: 'Name', type: 'Data', width: null }],
      view: {
        type: 'group_by',
        order_by: 'modified desc',
        group_by_field: 'kind',
      },
    }
    expect(getResponseState(list)).toEqual({
      orderBy: 'modified desc',
      columns: list.columns,
      groupByField: 'kind',
    })
    const kanban = {
      columns: [{ name: 'Small' }, { name: 'Large' }],
      view: {
        type: 'kanban',
        order_by: 'modified desc',
        column_field: 'kind',
        title_field: 'title',
        card_fields: ['name'],
      },
    }
    expect(getResponseState(kanban)).toMatchObject({
      columnField: 'kind',
      cardFields: ['name'],
      kanbanColumns: [{ name: 'Small' }, { name: 'Large' }],
    })
  })

  it('keeps the hidden columns the server picked, for Add Column', () => {
    const kanban = {
      columns: [{ name: 'ann' }],
      hidden_columns: ['bob'],
      view: { type: 'kanban', column_field: 'owner' },
    }
    expect(getResponseState(kanban).kanbanColumns).toEqual([
      { name: 'ann' },
      { name: 'bob', delete: true },
    ])
  })

  it('asks for the title, image and docstatus the cells read', () => {
    const meta = {
      title_field: 'title',
      image_field: 'logo',
      is_submittable: 1,
    }
    expect(getExtraFields(meta)).toEqual(['title', 'logo', 'docstatus'])
    expect(getExtraFields({})).toEqual([])
  })
})

describe('generic list columns', () => {
  it('maps CRM columns to ColumnSettings columns and back, typed from meta', () => {
    const crm = [
      { key: 'vendor', label: 'Vendor', type: 'Link', width: '10rem' },
      { key: 'modified', label: 'Last Modified', type: 'Datetime' },
    ]
    const settings = getSettingsColumns(crm)
    expect(settings).toEqual([
      { fieldname: 'vendor', label: 'Vendor', width: '10rem' },
      { fieldname: 'modified', label: 'Last Modified' },
    ])
    expect(getCrmColumns(settings, fields)).toEqual([
      {
        key: 'vendor',
        label: 'Vendor',
        type: 'Link',
        options: 'Supplier',
        width: '10rem',
      },
      { key: 'modified', label: 'Last Modified', type: 'Datetime' },
    ])
  })
})

describe('generic kanban', () => {
  const response = {
    columns: [{ name: 'Small', count: 1, total: 3, records: [{ name: 'A' }] }],
    view: {
      column_field: 'kind',
      title_field: 'title',
      card_fields: ['vendor'],
    },
  }

  it('keeps colors and deleted columns the server drops', () => {
    const own = [
      { name: 'Small', color: 'red' },
      { name: 'Large', delete: true },
    ]
    const data = getKanbanData(response, own)
    expect(data.column_field).toBe('kind')
    expect(data.data).toEqual([
      {
        column: { name: 'Small', color: 'red', count: 1, all_count: 3 },
        fields: ['vendor'],
        data: [{ name: 'A' }],
      },
      {
        column: { name: 'Large', delete: true, count: 0, all_count: 0 },
        fields: ['vendor'],
        data: [],
      },
    ])
  })

  it('saves columns without counts or a raised page length', () => {
    const columns = [
      {
        name: 'Small',
        color: 'red',
        count: 1,
        all_count: 3,
        page_length: 40,
        order: ['A'],
      },
    ]
    expect(getKanbanSettingsColumns(columns)).toEqual([
      { name: 'Small', color: 'red', order: ['A'] },
    ])
  })

  it('adds columns the server lists that the view lacks', () => {
    const own = [{ name: 'Small', color: 'red' }]
    expect(mergeKanbanColumns(own, ['Small', 'Large'])).toEqual([
      { name: 'Small', color: 'red' },
      { name: 'Large' },
    ])
  })
})

describe('generic group by', () => {
  it('groups by the values on the page, a Select in its own order', () => {
    const records = [{ kind: 'Large' }, { kind: 'Small' }, { kind: null }]
    expect(getGroupByField(records, fields[1])).toEqual({
      fieldname: 'kind',
      label: 'Kind',
      options: ['', 'Small', 'Large'],
    })
    expect(getGroupByField(records, null)).toBeNull()
  })
})

describe('generic list page size', () => {
  afterEach(() => vi.unstubAllGlobals())

  it('remembers a page size per doctype', () => {
    storePageSize('Vendor Bill', 100)
    expect(getStoredPageSize('Vendor Bill')).toBe(100)
    expect(getStoredPageSize('Purchase Note')).toBeNull()
  })

  it('ignores a size the footer does not offer', () => {
    localStorage.setItem('crm-list-page-size:Vendor Bill', '37')
    expect(getStoredPageSize('Vendor Bill')).toBeNull()
  })

  it('keeps working when storage is blocked', () => {
    const blocked = () => {
      throw new Error('blocked')
    }
    vi.stubGlobal('localStorage', { getItem: blocked, setItem: blocked })
    expect(() => storePageSize('Vendor Bill', 50)).not.toThrow()
    expect(getStoredPageSize('Vendor Bill')).toBeNull()
  })
})

describe('generic list requests', () => {
  function deferred() {
    let resolve, reject
    const promise = new Promise((res, rej) => ((resolve = res), (reject = rej)))
    return { promise, resolve, reject }
  }

  it('ends a replaced request as an abort, whether it answers or fails', async () => {
    const answers = [deferred(), deferred(), deferred()]
    let index = 0
    const fetch = getLatestOnlyFetcher(() => answers[index++].promise)
    const first = fetch({})
    const second = fetch({})
    const latest = fetch({})

    answers[0].resolve('old rows')
    answers[1].reject(new TypeError('Failed to fetch'))
    answers[2].resolve('new rows')

    await expect(first).rejects.toMatchObject({ name: 'AbortError' })
    await expect(second).rejects.toMatchObject({ name: 'AbortError' })
    await expect(latest).resolves.toBe('new rows')
  })

  it("passes the latest request's error on", async () => {
    const error = new Error('boom')
    const fetch = getLatestOnlyFetcher(() => Promise.reject(error))
    await expect(fetch({})).rejects.toBe(error)
  })
})

describe('generic quick filters', () => {
  const meta = (overrides = {}) => ({
    name: 'Vendor Bill',
    autoname: 'naming_series:',
    fields: [
      ...fields,
      { fieldname: 'title', fieldtype: 'Data', label: 'Title' },
    ].map((field) => ({
      ...field,
      in_standard_filter: ['kind', 'title'].includes(field.fieldname) ? 1 : 0,
    })),
    ...overrides,
  })
  const fieldnames = (json, overrides) =>
    getQuickFilterFields(json, meta(overrides))?.map((f) => f.fieldname)

  it('turns the saved fieldnames into fields in their order', () => {
    const json = JSON.stringify(['vendor', 'name', 'gone', 'kind'])
    expect(getQuickFilterFields(json, meta())).toEqual([
      {
        label: 'Vendor',
        value: 'vendor',
        fieldname: 'vendor',
        fieldtype: 'Link',
        options: 'Supplier',
      },
      {
        label: 'Name',
        value: 'name',
        fieldname: 'name',
        fieldtype: 'Link',
        options: 'Vendor Bill',
      },
      {
        label: 'Kind',
        value: 'kind',
        fieldname: 'kind',
        fieldtype: 'Select',
        options: 'Small\nLarge',
      },
    ])
  })

  it('waits for the meta', () => {
    expect(getQuickFilterFields(undefined, null)).toBe(undefined)
  })

  it('shows the standard filters, led by a readable name, when nothing is saved', () => {
    expect(fieldnames(undefined)).toEqual(['name', 'kind', 'title'])
  })

  it('leaves out a name that a title field or a hash stands in for', () => {
    expect(fieldnames(undefined, { title_field: 'title' })).toEqual([
      'kind',
      'title',
    ])
    expect(fieldnames(undefined, { autoname: '' })).toEqual(['kind', 'title'])
    expect(fieldnames(undefined, { autoname: 'hash' })).toEqual([
      'kind',
      'title',
    ])
    expect(fieldnames(undefined, { title_field: 'name' })).toEqual([
      'name',
      'kind',
      'title',
    ])
  })

  it('keeps a saved name even where the default leaves it out', () => {
    expect(fieldnames('["name"]', { autoname: 'hash' })).toEqual(['name'])
  })
})

describe('generic list liked-by-me filter', () => {
  it('is on while the filters hold it, in any operator case', () => {
    const user = 'ann@x.com'
    expect(getLikedFilter(user)).toEqual(['like', '%ann@x.com%'])
    expect(hasLikedFilter({ _liked_by: ['LIKE', '%ann@x.com%'] }, user)).toBe(
      true,
    )
    expect(hasLikedFilter({ _liked_by: ['like', '%bo@x.com%'] }, user)).toBe(
      false,
    )
    expect(hasLikedFilter({}, user)).toBe(false)
  })

  it('compares conditions by operator, any case, and value', () => {
    expect(isSameFilter(['LIKE', '%a%'], ['like', '%a%'])).toBe(true)
    expect(isSameFilter(['like', '%a%'], ['not like', '%a%'])).toBe(false)
    expect(isSameFilter('Open', 'Open')).toBe(true)
    expect(isSameFilter(undefined, ['like', '%a%'])).toBe(false)
  })
})

describe('getPagedListFetcher', () => {
  function pageAnswer({ start, page_length }) {
    const names = Array.from({ length: page_length }, (_, i) => `R${start + i}`)
    return Promise.resolve({
      records: names.map((name) => ({ name })),
      total: 1200,
      link_titles: { [`User::${start}`]: `User ${start}` },
    })
  }

  it('sends a page of 500 rows or fewer as it is', async () => {
    const fetcher = vi.fn((options) =>
      pageAnswer({ start: 0, ...options.params }),
    )
    const answer = await getPagedListFetcher(fetcher)({
      url: 'list',
      params: { doctype: 'CRM Lead', page_length: 500 },
    })
    expect(fetcher).toHaveBeenCalledTimes(1)
    expect(fetcher.mock.calls[0][0].params).toEqual({
      doctype: 'CRM Lead',
      page_length: 500,
    })
    expect(answer.records).toHaveLength(500)
  })

  it('loads a longer window as pages of 500 and joins them in order', async () => {
    const fetcher = vi.fn((options) => pageAnswer(options.params))
    const answer = await getPagedListFetcher(fetcher)({
      url: 'list',
      params: { doctype: 'CRM Lead', page_length: 1020 },
    })
    expect(fetcher.mock.calls.map(([options]) => options.params)).toEqual([
      { doctype: 'CRM Lead', start: 0, page_length: 500 },
      { doctype: 'CRM Lead', start: 500, page_length: 500 },
      { doctype: 'CRM Lead', start: 1000, page_length: 20 },
    ])
    expect(fetcher.mock.calls[0][0].url).toBe('list')
    expect(answer.records.map((record) => record.name).slice(498, 502)).toEqual(
      ['R498', 'R499', 'R500', 'R501'],
    )
    expect(answer.records).toHaveLength(1020)
    expect(answer.total).toBe(1200)
    expect(Object.keys(answer.link_titles)).toEqual([
      'User::0',
      'User::500',
      'User::1000',
    ])
  })

  it('leaves a kanban request, which has no page_length, alone', async () => {
    const fetcher = vi.fn(() => Promise.resolve({ columns: [] }))
    await getPagedListFetcher(fetcher)({ params: { doctype: 'CRM Lead' } })
    expect(fetcher).toHaveBeenCalledTimes(1)
  })
})

describe('getListScriptSources', () => {
  it('takes the List rows only, in their order', () => {
    const controls = {
      list_scripts: [
        { name: 'A', view: 'List', script: 'a' },
        { name: 'K', view: 'Kanban', script: 'k' },
        { name: 'B', view: 'List', script: 'b' },
      ],
    }
    expect(getListScriptSources(controls)).toEqual(['a', 'b'])
    expect(getListScriptSources(null)).toEqual([])
  })
})

describe('getSaveViewArgs', () => {
  it("parses a saved view's JSON text and names its doctype and type", () => {
    const row = {
      name: 7,
      dt: 'CRM Lead',
      type: 'kanban',
      label: 'Board (New)',
      icon: '',
      filters: '{"status": "Open"}',
      columns: '[]',
      kanban_columns: '[{"name": "New"}]',
      group_by_settings: null,
      order_by: 'modified desc',
    }
    expect(getSaveViewArgs(row)).toEqual({
      doctype: 'CRM Lead',
      view_type: 'kanban',
      label: 'Board (New)',
      icon: '',
      filters: { status: 'Open' },
      columns: [],
      kanban_columns: [{ name: 'New' }],
      order_by: 'modified desc',
    })
  })

  it("keeps the list's own payload as it is", () => {
    const payload = {
      doctype: 'ToDo',
      view_type: 'group_by',
      filters: {},
      group_by_settings: { fields: ['status'] },
      label: 'Mine',
    }
    expect(getSaveViewArgs(payload)).toEqual(payload)
  })
})
