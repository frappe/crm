import { createApp, h, nextTick } from 'vue'
import { createMemoryHistory, createRouter } from 'vue-router'

// the List kit with frappe#49238's header menu; each call's host is kept. A
// kit with the live slide also returns `columnStyle`; an older one does not
const hosts = []
let columnStyle = undefined
let keyboardRowOptions = null
const keyboardRowCalls = []
vi.mock('@framework/ui/experimental/List', async () => {
  const { defineComponent, h } = await import('vue')
  const stub = (name) => defineComponent({ name, render: () => h('div') })
  return {
    columnTracks: () => [],
    directionFor: () => null,
    nextSort: (sort) => sort,
    headerMenuGroups: (column, host) => {
      hosts.push(host)
      return [{ items: [{ label: `Hide ${column.label}`, onClick: () => {} }] }]
    },
    ListColumnPicker: stub('ListColumnPicker'),
    ListColumnDragLayer: stub('ListColumnDragLayer'),
    // frappe/frappe#<keyboard-row PR>: the keyboard row over the rows it is given
    useKeyboardRow: (keyboardRow, options) => {
      keyboardRowOptions = options
      return {
        isKeyboardRow: (key) => options.enabled() && keyboardRow.value === key,
        move: (delta) => keyboardRowCalls.push(['move', delta]),
        open: (open) => keyboardRowCalls.push(['open', open]),
      }
    },
    useColumnDrag: ({ onDrop }) => ({
      drag: { value: null },
      startDrag: (column) => onDrop(column.fieldname, null),
      ...(columnStyle && { columnStyle }),
    }),
  }
})
vi.mock('@/composables/phone', async () => {
  const { ref } = await import('vue')
  return { isPhone: ref(false) }
})
vi.mock('@/components/ListViews/GenericRowContextMenu.vue', () => ({
  default: { render: () => null },
}))

const { default: GenericGroupedList } = await import(
  '@/components/ListViews/GenericGroupedList.vue'
)

const columns = [
  { fieldname: 'lead_name', label: 'Full Name' },
  { fieldname: 'status', label: 'Status' },
  { fieldname: '_row_actions', label: '', menu: false },
]

const groups = [
  {
    group: 'Open',
    value: 'Open',
    fieldname: 'status',
    rows: [{ name: 'CRM-LEAD-1', lead_name: 'Ada Lovelace', status: 'Open' }],
  },
]

let app = null
afterEach(() => {
  app?.unmount()
  columnStyle = undefined
})

function draw(listeners = {}) {
  hosts.length = 0
  const root = document.createElement('div')
  document.body.appendChild(root)
  app = createApp({
    render: () =>
      h(GenericGroupedList, {
        groups,
        columns,
        rowLink: () => '/',
        doctype: 'CRM Lead',
        groupByFieldnames: ['status'],
        groupedFieldname: 'status',
        ...listeners,
      }),
  })
  app.config.globalProperties.__ = __
  // rows are links
  app.use(
    createRouter({
      history: createMemoryHistory(),
      routes: [{ path: '/:path(.*)*', component: { render: () => null } }],
    }),
  )
  app.config.warnHandler = () => {}
  app.mount(root)
  return root
}

describe('the Group by view header menu', () => {
  it('gives the menu the columns that have one, and the grouped field', async () => {
    draw({ onColumnHide: () => {} })
    await nextTick()
    const host = hosts[0]
    expect(host.fieldnames).toEqual(['lead_name', 'status'])
    expect(host.groupedFieldname).toBe('status')
    expect(host.canGroup('status')).toBe(true)
    expect(host.canFilter('lead_name')).toBe(true)
  })

  it('offers only the events the page listens to, and passes them on', async () => {
    const onColumnHide = vi.fn()
    draw({ onColumnHide })
    await nextTick()
    const host = hosts[0]
    expect(host.listensTo('column-hide')).toBe(true)
    expect(host.listensTo('column-insert')).toBe(false)
    host.emit('column-hide', { fieldname: 'status' })
    expect(onColumnHide).toHaveBeenCalledWith({ fieldname: 'status' })
  })

  it('drags only menu columns, and a drop moves the column', async () => {
    const onColumnMove = vi.fn()
    const root = draw({ onColumnMove })
    await nextTick()
    const cells = root.querySelectorAll('[data-drag-column]')
    expect([...cells].map((cell) => cell.dataset.dragColumn)).toEqual([
      'lead_name',
      'status',
    ])
    cells[0].dispatchEvent(new PointerEvent('pointerdown', { bubbles: true }))
    expect(onColumnMove).toHaveBeenCalledWith({
      fieldname: 'lead_name',
      before: null,
    })
  })

  it('does not drag when the page does not move columns', async () => {
    const root = draw()
    await nextTick()
    expect(root.querySelectorAll('[data-drag-column]').length).toBe(0)
  })

  it("slides a header and its row cells by the kit's columnStyle", async () => {
    // happy-dom drops `translate`, so the stub's style is a custom property
    columnStyle = (fieldname) =>
      fieldname === '_row_actions' ? undefined : { '--shift': fieldname }
    const root = draw({ onColumnMove: () => {} })
    await nextTick()
    const shift = (element) => element.style.getPropertyValue('--shift')
    expect(shift(root.querySelector('[data-drag-column="status"]'))).toBe(
      'status',
    )
    const cells = root.querySelectorAll(
      '[data-slot="list-row"] [data-slot="list-cell"]',
    )
    expect([...cells].map(shift)).toEqual(['', 'lead_name', 'status', ''])
  })

  it('draws no shift with a kit that has no columnStyle', async () => {
    const root = draw({ onColumnMove: () => {} })
    await nextTick()
    const header = root.querySelector('[data-drag-column="status"]')
    expect(header.getAttribute('style')).toBeNull()
  })
})

describe('the Group by view keyboard row', () => {
  const twoGroups = [
    {
      group: 'Open',
      value: 'Open',
      fieldname: 'status',
      rows: [
        { name: 'CRM-LEAD-1', lead_name: 'Ada', status: 'Open' },
        { name: 'CRM-LEAD-2', lead_name: 'Alan', status: 'Open' },
      ],
    },
    {
      group: 'Lost',
      value: 'Lost',
      fieldname: 'status',
      rows: [{ name: 'CRM-LEAD-3', lead_name: 'Grace', status: 'Lost' }],
    },
  ]

  it('moves over the rows of open groups and marks the keyboard row', async () => {
    let handle = null
    const root = draw({
      groups: twoGroups,
      keyboardRow: 'CRM-LEAD-2',
      ref: (instance) => (handle = instance),
    })
    await nextTick()
    expect(keyboardRowOptions.keys()).toEqual([
      'CRM-LEAD-1',
      'CRM-LEAD-2',
      'CRM-LEAD-3',
    ])
    const marked = root.querySelectorAll('[data-keyboard-row]')
    expect(marked).toHaveLength(1)
    expect(marked[0].getAttribute('href')).toBe('/')

    handle.moveKeyboardRow(1)
    handle.openKeyboardRow({ newTab: true })
    expect(keyboardRowCalls.splice(0)).toEqual([
      ['move', 1],
      ['open', { newTab: true }],
    ])

    // collapse the first group: its rows leave the keys
    root.querySelector('[aria-expanded]').click()
    await nextTick()
    expect(keyboardRowOptions.keys()).toEqual(['CRM-LEAD-3'])
  })
})
