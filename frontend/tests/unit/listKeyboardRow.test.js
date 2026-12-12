import GenericListView from '@/components/ListViews/GenericListView.vue'
import { singleKeysOn } from '@/composables/singleKeys'
import {
  createRowCursor,
  hasKeyboardRow,
  isControlTarget,
  keyboardRowSupported,
  rememberKeyboardOpen,
} from '@/utils/genericListKeys'
import { createApp, defineComponent, h, nextTick, reactive } from 'vue'

// the shared List with frappe's keyboard row: J and K step `keyboardRow`
// through the rows; open is recorded
const opened = vi.hoisted(() => [])
vi.mock('@framework/ui/experimental/List', async () => {
  const { defineComponent, h } = await import('vue')
  const List = defineComponent({
    props: ['rows', 'columns', 'keyboardRow'],
    emits: ['update:keyboardRow'],
    setup(props, { slots, expose, emit }) {
      const names = () => props.rows.map((row) => String(row.name))
      expose({
        viewportElement: null,
        moveKeyboardRow(delta) {
          const index = names().indexOf(props.keyboardRow)
          const next =
            index < 0
              ? 0
              : Math.min(Math.max(index + delta, 0), names().length - 1)
          emit('update:keyboardRow', names()[next])
        },
        openKeyboardRow: (options) => opened.push([props.keyboardRow, options]),
      })
      return () =>
        h(
          'div',
          { 'data-slot': 'list' },
          props.rows.map((row) =>
            h(
              'a',
              {
                'data-slot': 'list-row',
                href: `/todo/${row.name}`,
                'data-keyboard-row':
                  props.keyboardRow === String(row.name) || undefined,
              },
              [
                h('button', { type: 'button', 'data-test': 'check' }),
                ...props.columns.map((column) =>
                  h('div', { 'data-slot': 'list-cell' }, [
                    slots.cell?.({ row, column }),
                  ]),
                ),
              ],
            ),
          ),
        )
    },
  })
  return { List }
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
vi.mock('@/components/ListBulkActions.vue', async () => {
  const { defineComponent, h } = await import('vue')
  return {
    default: defineComponent({
      setup(_, { expose }) {
        expose({ customListActions: [], bulkActions: () => [] })
        return () => h('div')
      },
    }),
  }
})
vi.mock('@/composables/useVisitedRecords', () => ({
  useVisitedRecords: () => ({ isVisited: () => false }),
}))
vi.mock('@/router', () => ({ default: {} }))
const phone = vi.hoisted(() => ({ value: false }))
vi.mock('@/composables/phone', async () => {
  const { ref } = await import('vue')
  const isPhone = ref(false)
  Object.defineProperty(phone, 'value', {
    get: () => isPhone.value,
    set: (value) => (isPhone.value = value),
  })
  return { isPhone }
})
vi.mock('vue-router', async (importOriginal) => ({
  ...(await importOriginal()),
  useRouter: () => ({ resolve: () => ({ href: '/crm/todo/T-1' }), push() {} }),
}))

const ROWS = [
  { name: 'T-1', description: 'One' },
  { name: 'T-2', description: 'Two' },
  { name: 'T-3', description: 'Three' },
]

let app
let root
let selections
let view

async function mountList() {
  selections = reactive([])
  root = document.createElement('div')
  document.body.replaceChildren(root)
  app = createApp(
    defineComponent({
      render: () =>
        h(GenericListView, {
          ref: (instance) => (view = instance),
          doctype: 'ToDo',
          list: { data: { permissions: {} }, reload: () => {} },
          columns: [{ key: 'description', label: 'Description' }],
          rows: ROWS,
          rowCount: 3,
          onSelectionsChanged: (set) => selections.push([...set]),
        }),
    }),
  )
  app.config.globalProperties.__ = globalThis.__
  app.mount(root)
  await nextTick()
}

/** Presses a key on `target` (the page by default); returns the event, to see if a binding took it. */
async function press(init, target = document.body) {
  const event = new KeyboardEvent('keydown', {
    bubbles: true,
    cancelable: true,
    ...init,
  })
  target.dispatchEvent(event)
  await nextTick()
  return event
}

const keyboardRowName = () =>
  root
    .querySelector('[data-keyboard-row] [data-row-name]')
    ?.getAttribute('data-row-name') ?? null

beforeEach(() => (keyboardRowSupported.value = true))
afterEach(() => {
  app?.unmount()
  opened.length = 0
  phone.value = false
  singleKeysOn.value = true
})

describe('the keyboard row keys', () => {
  it('finds the keyboard row on the List', async () => {
    expect(hasKeyboardRow({ props: { keyboardRow: {} } })).toBe(true)
    expect(hasKeyboardRow({ props: ['rows', 'keyboardRow'] })).toBe(true)
    expect(hasKeyboardRow({ props: { rows: {} } })).toBe(false)
    expect(hasKeyboardRow({})).toBe(false)
  })

  it('moves down with J and ↓ and up with K and ↑', async () => {
    await mountList()
    expect((await press({ key: 'j' })).defaultPrevented).toBe(true)
    expect(keyboardRowName()).toBe('T-1')
    await press({ key: 'ArrowDown' })
    await press({ key: 'j' })
    expect(keyboardRowName()).toBe('T-3')
    await press({ key: 'k' })
    expect(keyboardRowName()).toBe('T-2')
    await press({ key: 'ArrowUp' })
    expect(keyboardRowName()).toBe('T-1')
  })

  it('opens the keyboard row with ↵, and in a new tab with ⌘↵ or Ctrl+↵', async () => {
    await mountList()
    expect((await press({ key: 'Enter' })).defaultPrevented).toBe(false)
    expect(opened).toEqual([])
    await press({ key: 'j' })
    await press({ key: 'Enter' })
    await press({ key: 'Enter', metaKey: true })
    await press({ key: 'Enter', ctrlKey: true })
    expect(opened).toEqual([
      ['T-1', undefined],
      ['T-1', { newTab: true }],
      ['T-1', { newTab: true }],
    ])
  })

  it('leaves Enter to a focused button, link or checkbox', async () => {
    await mountList()
    await press({ key: 'j' })
    const button = root.querySelector('[data-test=check]')
    const event = await press({ key: 'Enter' }, button)
    expect(event.defaultPrevented).toBe(false)
    const checkbox = document.createElement('div')
    checkbox.setAttribute('role', 'checkbox')
    document.body.append(checkbox)
    await press({ key: 'Enter', metaKey: true }, checkbox)
    expect(opened).toEqual([])
    expect(isControlTarget(document.createElement('a'))).toBe(false)
  })

  it('takes focus off a control when the keyboard row moves, so ↵ opens the row', async () => {
    await mountList()
    const button = root.querySelector('[data-test=check]')
    button.focus()
    expect(document.activeElement).toBe(button)
    await press({ key: 'j' }, button)
    expect(document.activeElement).not.toBe(button)
    await press({ key: 'Enter' })
    expect(opened).toEqual([['T-1', undefined]])
  })

  it('clears the keyboard row with Esc after the selection', async () => {
    await mountList()
    await press({ key: 'j' })
    await press({ key: 'x' })
    expect(selections.at(-1)).toEqual(['T-1'])
    await press({ key: 'Escape' })
    expect(selections.at(-1)).toEqual([])
    expect(keyboardRowName()).toBe('T-1')
    await press({ key: 'Escape' })
    expect(keyboardRowName()).toBeNull()
    expect((await press({ key: 'Escape' })).defaultPrevented).toBe(false)
  })

  it('selects the keyboard row with X, unless the pointer is over a row', async () => {
    await mountList()
    await press({ key: 'j' })
    await press({ key: 'j' })
    const row = (name) =>
      root.querySelector(`[data-row-name="${name}"]`).closest('a')
    row('T-3').dispatchEvent(new Event('pointerover', { bubbles: true }))
    await press({ key: 'x' })
    expect(selections.at(-1)).toEqual(['T-3'])
    root.firstElementChild.dispatchEvent(new Event('pointerleave'))
    await press({ key: 'x' })
    expect(selections.at(-1)).toEqual(['T-3', 'T-2'])
  })

  it('passes every key through on a frappe without the keyboard row', async () => {
    await mountList()
    // as GenericListView finds it on a List with no keyboardRow
    keyboardRowSupported.value = false
    for (const key of ['j', 'k', 'ArrowDown', 'ArrowUp', 'Enter']) {
      expect((await press({ key })).defaultPrevented).toBe(false)
    }
    expect(keyboardRowName()).toBeNull()
    expect(opened).toEqual([])
  })

  it('is off with single-key shortcuts off, the arrows too, and on a phone', async () => {
    await mountList()
    singleKeysOn.value = false
    for (const key of ['j', 'ArrowDown']) {
      expect((await press({ key })).defaultPrevented).toBe(false)
    }
    singleKeysOn.value = true
    phone.value = true
    expect((await press({ key: 'ArrowDown' })).defaultPrevented).toBe(false)
    expect(
      (await press({ key: 'Enter', metaKey: true })).defaultPrevented,
    ).toBe(false)
    expect(keyboardRowName()).toBeNull()
  })

  it('starts on the row it opened when the user comes back', async () => {
    await mountList()
    view.resumeKeyboardRow('T-2')
    await nextTick()
    expect(keyboardRowName()).toBeNull()
    rememberKeyboardOpen('ToDo', 'T-2')
    view.resumeKeyboardRow('T-2')
    await nextTick()
    expect(keyboardRowName()).toBe('T-2')
  })
})

describe('the row X acts on', () => {
  it('is the hovered row, else the later of the keyboard row and focus', () => {
    const cursor = createRowCursor()
    cursor.focus('A')
    cursor.keyboard('B')
    expect(cursor.current).toBe('B')
    cursor.hover('C')
    expect(cursor.current).toBe('C')
    cursor.hover(null)
    cursor.focus('D')
    expect(cursor.current).toBe('D')
    cursor.focus(null)
    expect(cursor.current).toBe('B')
    cursor.keyboard(null)
    expect(cursor.current).toBeNull()
  })
})
