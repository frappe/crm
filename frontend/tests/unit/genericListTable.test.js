import GenericListView from '@/components/ListViews/GenericListView.vue'
import { getDoctypeRoute } from '@/utils/doctypeRoutes'
import { createApp, defineComponent, h, nextTick, reactive } from 'vue'

// the shared List as rows of links whose cells come from the `cell` slot
vi.mock('@framework/ui/experimental/List', async () => {
  const { defineComponent, h } = await import('vue')
  const List = defineComponent({
    props: ['rows', 'columns'],
    setup(props, { slots, expose }) {
      expose({ viewportElement: null })
      return () =>
        h('div', { 'data-slot': 'list' }, [
          props.rows.map((row) =>
            h(
              'a',
              { 'data-slot': 'list-row', href: `/todo/${row.name}` },
              props.columns.map((column) =>
                h('div', { 'data-slot': 'list-cell' }, [
                  slots.cell?.({ row, column }),
                ]),
              ),
            ),
          ),
          props.rows.length ? null : slots.empty?.(),
        ])
    },
  })
  return { List }
})

vi.mock('@/components/ListViews/GenericGroupedList.vue', async () => {
  const { h } = await import('vue')
  return { default: { render: () => h('div', { 'data-slot': 'list' }) } }
})

vi.mock('@/components/ListViews/GenericCell.vue', async () => {
  const { defineComponent, h } = await import('vue')
  return {
    default: defineComponent({
      props: ['record', 'column'],
      setup: (props) => () =>
        h('span', { class: 'text-base' }, props.record[props.column.key]),
    }),
  }
})

const bulkCalls = vi.hoisted(() => [])
vi.mock('@/components/ListBulkActions.vue', async () => {
  const { defineComponent, h } = await import('vue')
  const action = (key, label) => ({ key, label, onClick: () => {} })
  return {
    default: defineComponent({
      setup(_, { expose }) {
        expose({
          customListActions: [],
          bulkActions(selections) {
            bulkCalls.push([...selections])
            return [
              action('edit', 'Edit'),
              action('delete', 'Delete'),
              action('clear_assignment', 'Clear Assignment'),
            ]
          },
        })
        return () => h('div')
      },
    }),
  }
})

const menus = vi.hoisted(() => [])
vi.mock('@/components/ListViews/GenericRowContextMenu.vue', async () => {
  const { defineComponent, h } = await import('vue')
  return {
    default: defineComponent({
      props: ['at', 'options'],
      setup(props) {
        menus.push(props)
        return () => h('div', { 'data-test': 'context-menu' })
      },
    }),
  }
})

vi.mock('@/composables/useVisitedRecords', () => ({
  useVisitedRecords: () => ({
    isVisited: (seen) => JSON.parse(seen || '[]').includes('me@example.com'),
  }),
}))

vi.mock('@/router', () => ({ default: {} }))
// the Group by header's right-click menu reads it, and it reads the router
vi.mock('@/composables/phone', async () => {
  const { ref } = await import('vue')
  return { isPhone: ref(false) }
})
const routerPush = vi.hoisted(() => vi.fn())
vi.mock('vue-router', async (importOriginal) => ({
  ...(await importOriginal()),
  useRouter: () => ({
    resolve: () => ({ href: '/crm/todo/T-2' }),
    push: routerPush,
  }),
}))

const ROWS = [
  { name: 'T-1', description: 'Seen', _seen: '["me@example.com"]' },
  { name: 'T-2', description: 'Unseen', _seen: null },
  { name: 'T-3', description: 'Third', _seen: '[]' },
]

let app
let root
let events

async function mountList(props = {}, slots = {}) {
  events = reactive({ selections: [], count: 0 })
  root = document.createElement('div')
  document.body.replaceChildren(root)
  app = createApp(
    defineComponent({
      render: () =>
        h(
          GenericListView,
          {
            doctype: 'ToDo',
            list: { data: { permissions: {} }, reload: () => {} },
            columns: [{ key: 'description', label: 'Description' }],
            rows: ROWS,
            totalCount: 1000,
            rowCount: 3,
            onSelectionsChanged: (set) => events.selections.push([...set]),
            onCount: () => events.count++,
            ...props,
          },
          slots,
        ),
    }),
  )
  app.config.globalProperties.__ = globalThis.__
  app.mount(root)
  await nextTick()
}

const rowEl = (name) =>
  root
    .querySelector(`[data-row-name="${name}"]`)
    .closest('[data-slot=list-row]')
const key = (init) => window.dispatchEvent(new KeyboardEvent('keydown', init))

afterEach(() => {
  app?.unmount()
  menus.length = 0
  bulkCalls.length = 0
})

describe('generic list table', () => {
  it('marks unseen rows dark and medium, seen ones gray, in their first cell', async () => {
    await mountList()
    const mark = (name) => root.querySelector(`[data-row-name="${name}"]`)
    expect(mark('T-1').className).not.toContain('font-medium')
    expect(mark('T-1').className).toContain('[&_.text-base]:text-ink-gray-6')
    expect(mark('T-2').className).toContain('[&_.text-base]:text-ink-gray-9')
    expect(mark('T-2').className).toContain('[&_.text-base]:font-medium')
    expect(mark('T-3').className).toContain('[&_.text-base]:font-medium')
  })

  it('toggles the hovered row with x, extends with Shift+X, clears with Esc', async () => {
    await mountList()
    rowEl('T-1').dispatchEvent(new Event('pointerover', { bubbles: true }))
    key({ key: 'x' })
    await nextTick()
    expect(events.selections.at(-1)).toEqual(['T-1'])
    expect(root.querySelector('[role=toolbar]')).not.toBeNull()
    expect(root.querySelector('[data-room]')).not.toBeNull()

    rowEl('T-3').dispatchEvent(new Event('pointerover', { bubbles: true }))
    key({ key: 'X', shiftKey: true })
    await nextTick()
    expect(events.selections.at(-1)).toEqual(['T-1', 'T-2', 'T-3'])
    expect(root.querySelectorAll('[data-row-tint]')).toHaveLength(3)

    key({ key: 'Escape' })
    await nextTick()
    expect(events.selections.at(-1)).toEqual([])
  })

  it("opens the bulk bar's More with .", async () => {
    await mountList()
    rowEl('T-1').dispatchEvent(new Event('pointerover', { bubbles: true }))
    key({ key: 'x' })
    await nextTick()
    key({ key: '.' })
    await new Promise((resolve) => setTimeout(resolve, 50))
    const menu = document.querySelector('[role=menu]')
    expect(menu?.textContent).toContain('Clear Assignment')
  })

  it('ignores the keys while typing in a field', async () => {
    await mountList()
    rowEl('T-1').dispatchEvent(new Event('pointerover', { bubbles: true }))
    const input = document.createElement('input')
    document.body.append(input)
    input.dispatchEvent(
      new KeyboardEvent('keydown', { key: 'x', bubbles: true }),
    )
    await nextTick()
    expect(events.selections).toEqual([])
  })

  it('highlights a right-clicked row without selecting it, and hides the bulk bar', async () => {
    await mountList()
    rowEl('T-1').dispatchEvent(new Event('pointerover', { bubbles: true }))
    key({ key: 'x' })
    await nextTick()
    const event = new MouseEvent('contextmenu', {
      bubbles: true,
      cancelable: true,
      clientX: 40,
      clientY: 60,
    })
    rowEl('T-2').querySelector('span').dispatchEvent(event)
    await nextTick()
    expect(event.defaultPrevented).toBe(true)
    expect(events.selections.at(-1)).toEqual(['T-1'])
    expect(menus.at(-1).at).toEqual({ x: 40, y: 60 })
    expect(bulkCalls.at(-1)).toEqual(['T-2'])
    const open = menus.at(-1).options[0].options[0]
    expect(open.label).toBe('Open')
    // the route, not the href with the router's base, which would open /crm/crm/…
    open.onClick()
    expect(routerPush).toHaveBeenLastCalledWith(getDoctypeRoute('ToDo', 'T-2'))
    expect(rowEl('T-2').querySelector('[data-row-tint]')).not.toBeNull()
    // the bar leaves through its transition
    await new Promise((resolve) => setTimeout(resolve, 50))
    expect(root.querySelector('[role=toolbar]')).toBeNull()
  })

  it('acts on the selection from a row inside it', async () => {
    await mountList()
    for (const name of ['T-1', 'T-2']) {
      rowEl(name).dispatchEvent(new Event('pointerover', { bubbles: true }))
      key({ key: 'x' })
    }
    await nextTick()
    rowEl('T-2').dispatchEvent(
      new MouseEvent('contextmenu', { bubbles: true, cancelable: true }),
    )
    await nextTick()
    expect(bulkCalls.at(-1)).toEqual(['T-1', 'T-2'])
    expect(menus.at(-1).options[0].group).toBe('2 selected')
  })

  it('keeps the browser menu on Shift + right-click', async () => {
    await mountList()
    const event = new MouseEvent('contextmenu', {
      bubbles: true,
      cancelable: true,
      shiftKey: true,
    })
    rowEl('T-1').dispatchEvent(event)
    await nextTick()
    expect(event.defaultPrevented).toBe(false)
    expect(menus).toHaveLength(0)
  })

  it.each([
    ['a list', null],
    ['a Group by view', []],
  ])('draws the empty message of %s outside its table', async (_, groups) => {
    const empty = () => h('p', { 'data-test': 'empty' }, 'No matching records')
    await mountList({ rows: [], groups }, { empty })
    const message = root.querySelector('[data-test=empty]')
    expect(message).not.toBeNull()
    expect(message.closest('[data-slot=list]')).toBeNull()
  })

  it('leaves room under the rows while the save bar shows', async () => {
    await mountList({ saveBarOpen: true })
    expect(root.querySelector('[data-room]')).not.toBeNull()
  })

  it('shows the ⋯ column only while a shown row has an action', async () => {
    const copy = { label: 'Copy', condition: (row) => row.name === 'T-2' }
    await mountList({ rowActions: [copy] })
    expect(root.querySelectorAll('[data-row-actions]')).toHaveLength(3)
    expect(root.querySelector('[data-row-actions-column]')).not.toBeNull()
    app.unmount()

    // calling is off: no row has Call back, so no column of empty cells
    const none = { label: 'Call back', condition: () => false }
    await mountList({ rowActions: [none] })
    expect(root.querySelector('[data-row-actions]')).toBeNull()
    expect(root.querySelector('[data-row-actions-column]')).toBeNull()
  })

  it('draws nothing in the blank column that keeps ⋯ on the right lane', async () => {
    await mountList({
      columns: [{ key: 'description', label: 'Description', width: '10rem' }],
      rowActions: [{ label: 'Copy' }],
    })
    const cells = [...rowEl('T-1').querySelectorAll('[data-slot=list-cell]')]
    expect(cells).toHaveLength(3)
    expect(cells[1].innerHTML).toBe('<!--v-if-->')
    expect(cells[2].querySelector('[data-row-actions]')).not.toBeNull()
  })

  it("opens ⋯'s menu, not the row, when the press's click is stopped on window", async () => {
    await mountList({ rowActions: [{ label: 'Copy' }] })
    const trigger = rowEl('T-1').querySelector('[aria-haspopup=menu]')
    // as frappe-ui's Dropdown swallows the click of the press that opened it
    const swallow = (event) => event.stopPropagation()
    window.addEventListener('click', swallow, { capture: true, once: true })
    const click = new MouseEvent('click', {
      bubbles: true,
      cancelable: true,
      detail: 1,
    })
    trigger.dispatchEvent(click)
    expect(click.defaultPrevented).toBe(true)
  })

  it('leaves clicks outside a menu trigger to the row link', async () => {
    await mountList({ rowActions: [{ label: 'Copy' }] })
    const cell = rowEl('T-1').querySelector('[data-row-name]')
    const click = new MouseEvent('click', { bubbles: true, cancelable: true })
    cell.dispatchEvent(click)
    expect(click.defaultPrevented).toBe(false)
  })

  it('asks for the exact count from a capped total', async () => {
    await mountList({ totalCapped: true })
    const total = [...root.querySelectorAll('button')].find((b) =>
      b.textContent.includes('1,000+'),
    )
    total.click()
    expect(events.count).toBe(1)
    expect(root.textContent).toContain('3 of')
  })
})
