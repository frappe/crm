// PhoneListRows: a long-press on a row turns Select on with it picked, a
// long-press while selecting toggles, and one on a group title opens its menu.
import { createApp, h, nextTick, ref } from 'vue'

const host = vi.hoisted(() => ({ sheets: [] }))

vi.mock('@/components/DropdownSheet.vue', async () => {
  const { defineComponent, h } = await import('vue')
  return {
    default: defineComponent({
      props: { options: Array, title: String, open: Boolean },
      setup(props, { slots }) {
        host.sheets.push(props)
        return () => h('div', slots.default?.())
      },
    }),
  }
})
vi.mock('@/components/ListViews/phone/PhoneListRow.vue', async () => {
  const { defineComponent, h } = await import('vue')
  return {
    default: defineComponent({
      props: { row: Object },
      setup: (props) => () => h('span', { class: 'cell' }, props.row.name),
    }),
  }
})
vi.mock('@/data/recordBodyData', () => ({ seedRecordBody: vi.fn() }))
vi.mock('@/utils/doctypeRoutes', () => ({
  getDoctypeRoute: (doctype, name) => `/${doctype}/${name}`,
}))
vi.mock('@/utils/genericListPhone', () => ({
  getPhoneRowActions: () => [],
  getPhoneRowParts: () => ({}),
  getPhoneTitle: (row) => row.name,
}))

const PhoneListRows = (
  await import('@/components/ListViews/phone/PhoneListRows.vue')
).default

const rows = [{ name: 'L-1' }, { name: 'L-2' }]
let app, root, state

async function mount(props = {}) {
  root = document.createElement('div')
  document.body.appendChild(root)
  state = { selection: ref([]), selecting: ref(false) }
  app = createApp({
    render: () =>
      h(PhoneListRows, {
        doctype: 'CRM Lead',
        rows,
        selection: state.selection.value,
        'onUpdate:selection': (value) => (state.selection.value = value),
        selecting: state.selecting.value,
        'onUpdate:selecting': (value) => (state.selecting.value = value),
        ...props,
      }),
  })
  app.component('RouterLink', {
    props: ['to'],
    setup:
      (_, { slots }) =>
      () =>
        h('a', slots.default?.()),
  })
  app.component('Button', { setup: () => () => h('button') })
  app.config.globalProperties.__ = globalThis.__
  app.mount(root)
  // useLongPress binds its listener after the render
  await nextTick()
}

function longPress(element) {
  const down = new MouseEvent('pointerdown', { bubbles: true })
  Object.assign(down, { pointerType: 'touch', pointerId: 1, isPrimary: true })
  element.dispatchEvent(down)
  vi.advanceTimersByTime(400)
  const up = new MouseEvent('pointerup', { bubbles: true })
  Object.assign(up, { pointerType: 'touch', pointerId: 1, isPrimary: true })
  window.dispatchEvent(up)
}

const cell = (name) =>
  [...root.querySelectorAll('.cell')].find((el) => el.textContent === name)

beforeEach(() => {
  vi.useFakeTimers()
  host.sheets = []
})
afterEach(() => {
  app.unmount()
  root.remove()
  window.dispatchEvent(new KeyboardEvent('keydown'))
  vi.useRealTimers()
})

describe('PhoneListRows long-press', () => {
  test('turns Select on with the pressed row picked', async () => {
    await mount()
    longPress(cell('L-2'))
    await nextTick()
    expect(state.selecting.value).toBe(true)
    expect(state.selection.value).toEqual(['L-2'])
  })

  test('toggles a row while selecting, as a tap does', async () => {
    await mount()
    longPress(cell('L-2'))
    await nextTick()
    longPress(cell('L-1'))
    await nextTick()
    expect(state.selection.value).toEqual(['L-2', 'L-1'])
    longPress(cell('L-2'))
    await nextTick()
    expect(state.selection.value).toEqual(['L-1'])
  })

  test("opens a group title's menu; its Select N picks the group", async () => {
    await mount({
      groups: [
        {
          label: 'Status',
          group: 'Open',
          value: 'Open',
          fieldname: 'status',
          rows,
        },
      ],
    })
    longPress(root.querySelector('[data-group-index="0"]'))
    await nextTick()
    const sheet = host.sheets.at(-1)
    expect(sheet.open).toBe(true)
    expect(sheet.title).toBe('Open')
    sheet.options[0].options[0].onClick()
    await nextTick()
    expect(state.selecting.value).toBe(true)
    expect(state.selection.value).toEqual(['L-1', 'L-2'])
  })
})
