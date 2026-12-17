import { reactive, ref } from 'vue'

const toasts = []
vi.mock('frappe-ui', () => ({
  toast: (message, options) => toasts.push({ message, options }),
}))

const { useListColumnMenu } = await import('@/composables/listColumnMenu')
const { takeGroupByRequest } = await import('@/composables/groupByRequest')
const { getSupportedBindings, moveColumn, restoreColumn } = await import(
  '@/utils/columnMenu'
)

const fields = ref([
  { fieldname: 'lead_name', label: 'Full Name', fieldtype: 'Data' },
  { fieldname: 'status', label: 'Status', fieldtype: 'Select' },
  {
    fieldname: 'territory',
    label: 'Territory',
    fieldtype: 'Link',
    options: 'CRM Territory',
  },
  { fieldname: 'products', label: 'Products', fieldtype: 'Table' },
])

const keys = (view) => view.settings.columns.map((column) => column.key)

function setup(viewType = 'list') {
  toasts.length = 0
  const view = {
    doctype: 'CRM Lead',
    settings: reactive({
      columns: [
        { key: 'lead_name', label: 'Full Name', type: 'Data' },
        { key: 'status', label: 'Status', type: 'Select', width: '140px' },
        { key: 'modified', label: 'Last Modified', type: 'Datetime' },
      ],
      groupByField: null,
    }),
    setSplitField: vi.fn(),
  }
  const router = { push: vi.fn(() => Promise.resolve()) }
  const openFilter = vi.fn()
  const menu = useListColumnMenu({ view, viewType, fields, router, openFilter })
  return { view, router, openFilter, menu }
}

describe('the list header menu', () => {
  test('Insert offers the Columns picker fields not shown', () => {
    const { menu } = setup()
    const offered = menu.value.insertableColumns.map((c) => c.fieldname)
    expect(offered).toEqual([
      'territory',
      '_liked_by',
      '_assign',
      '_user_tags',
      '_comments',
    ])
  })

  test('Insert puts the field on the side asked, with no width', () => {
    const { view, menu } = setup()
    const field = { fieldname: 'territory', label: 'Territory' }
    menu.value.onColumnInsert({ fieldname: 'status', side: 'right', field })
    expect(keys(view)).toEqual(['lead_name', 'status', 'territory', 'modified'])
    expect(view.settings.columns[2]).toEqual({
      key: 'territory',
      label: 'Territory',
      type: 'Link',
      options: 'CRM Territory',
    })
    menu.value.onColumnInsert({
      fieldname: 'lead_name',
      side: 'left',
      field: { fieldname: '_assign', label: 'Assigned To' },
    })
    expect(keys(view)[0]).toBe('_assign')
  })

  test('Insert of a field not offered changes nothing', () => {
    const { view, menu } = setup()
    const field = { fieldname: 'status', label: 'Status' }
    menu.value.onColumnInsert({ fieldname: 'lead_name', side: 'right', field })
    expect(keys(view)).toEqual(['lead_name', 'status', 'modified'])
  })

  test('Move puts a column before another, keeping its width', () => {
    const { view, menu } = setup()
    menu.value.onColumnMove({ fieldname: 'status', before: 'lead_name' })
    expect(keys(view)).toEqual(['status', 'lead_name', 'modified'])
    expect(view.settings.columns[0].width).toBe('140px')
    menu.value.onColumnMove({ fieldname: 'status', before: null })
    expect(keys(view)).toEqual(['lead_name', 'modified', 'status'])
    menu.value.onColumnMove({ fieldname: 'status', before: 'status' })
    expect(keys(view)).toEqual(['lead_name', 'modified', 'status'])
  })

  test('Hide removes the column and Undo puts it back with its width', () => {
    const { view, menu } = setup()
    menu.value.onColumnHide({ fieldname: 'status' })
    expect(keys(view)).toEqual(['lead_name', 'modified'])
    expect(toasts[0].message).toBe('Status hidden')

    menu.value.onColumnMove({ fieldname: 'modified', before: 'lead_name' })
    toasts[0].options.action.onClick()
    expect(keys(view)).toEqual(['modified', 'status', 'lead_name'])
    expect(view.settings.columns[1].width).toBe('140px')

    toasts[0].options.action.onClick()
    expect(keys(view)).toEqual(['modified', 'status', 'lead_name'])
  })

  test('Filter by opens the toolbar Filter for the field', () => {
    const { menu, openFilter } = setup()
    menu.value.onColumnFilter({ fieldname: 'status' })
    expect(openFilter).toHaveBeenCalledWith('status')
  })

  test('Group by in the list view opens the Group by view for the field', async () => {
    const { menu, router } = setup()
    await menu.value.onColumnGroupBy({ fieldname: 'status' })
    expect(router.push).toHaveBeenCalled()
    expect(takeGroupByRequest('CRM Lead')).toBe('status')
    expect(takeGroupByRequest('CRM Lead')).toBe(null)
  })

  test('a Group by whose navigation does not happen is dropped', async () => {
    const { menu, router } = setup()
    router.push.mockResolvedValue({ type: 4 })
    await menu.value.onColumnGroupBy({ fieldname: 'status' })
    expect(takeGroupByRequest('CRM Lead')).toBe(null)
  })

  test('Group by in the Group by view sets its field', () => {
    const { view, menu, router } = setup('group_by')
    menu.value.onColumnGroupBy({ fieldname: 'status' })
    expect(view.setSplitField).toHaveBeenCalledWith('status')
    expect(router.push).not.toHaveBeenCalled()
  })

  test('Group by offers the Group by picker fields', () => {
    const { menu } = setup()
    expect(menu.value.groupByFieldnames).toEqual([
      'status',
      'territory',
      'owner',
      'modified_by',
    ])
  })
})

describe('column helpers', () => {
  const columns = [{ key: 'a' }, { key: 'b' }, { key: 'c' }]

  const order = (move) => moveColumn(columns, move).map((c) => c.key)

  test('a drag lands before the column it names, or last', () => {
    expect(order({ fieldname: 'c', before: 'a' })).toEqual(['c', 'a', 'b'])
    expect(order({ fieldname: 'a', before: 'c' })).toEqual(['b', 'a', 'c'])
    expect(order({ fieldname: 'a', before: null })).toEqual(['b', 'c', 'a'])
    expect(moveColumn(columns, { fieldname: 'a', before: 'gone' })).toBe(
      columns,
    )
  })

  test('a restore past the end lands last', () => {
    const restored = restoreColumn([{ key: 'a' }], {
      column: { key: 'z' },
      index: 5,
    })
    expect(restored.map((c) => c.key)).toEqual(['a', 'z'])
  })

  test('a List without the header menu gets none of its bindings', () => {
    const bindings = {
      insertableColumns: [],
      onColumnHide: () => {},
      onColumnMove: () => {},
    }
    const oldList = { props: { columns: {} }, emits: ['column-resize'] }
    const newList = { props: { insertableColumns: {} }, emits: ['column-hide'] }
    expect(getSupportedBindings(oldList, bindings)).toEqual({})
    expect(Object.keys(getSupportedBindings(newList, bindings))).toEqual([
      'insertableColumns',
      'onColumnHide',
    ])
    expect(getSupportedBindings(newList, null)).toEqual({})
  })
})
