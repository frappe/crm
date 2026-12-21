import { afterEach, describe, expect, it, vi } from 'vitest'
import { createApp, h, nextTick, ref } from 'vue'

// renders its attributes, so tests read labels off the DOM and click buttons
const stub = (tag) => ({
  inheritAttrs: false,
  setup:
    (_, { attrs, slots }) =>
    () =>
      h(tag, attrs, slots.default?.()),
})
let menuGroups = []

vi.mock('frappe-ui', () => ({
  Button: stub('button'),
  TextInput: stub('input'),
  Tooltip: stub('span'),
}))
vi.mock('@/utils', () => ({ parseColor: (color) => `text-${color}` }))
vi.mock('@/components/ContextMenu/ActionContextMenu.vue', () => ({
  default: {
    props: ['groups'],
    setup:
      (props, { slots }) =>
      () => {
        menuGroups = props.groups
        return h('div', slots.default?.())
      },
  },
}))

const { default: ChoiceList } = await import(
  '@/components/FlowSetup/pieces/ChoiceList.vue'
)
const { newChip } = await import('@/components/FlowSetup/pieces/choiceList')

describe('ChoiceList', () => {
  let app
  let root
  const rows = ref([])
  const changes = []

  function mount(props = {}) {
    rows.value = [
      newChip('Email', 'Email'),
      newChip('Website', 'Website'),
      newChip('Referral', 'Referral'),
    ]
    root = document.createElement('div')
    app = createApp({
      render: () =>
        h(ChoiceList, {
          label: 'Lead sources',
          rows: rows.value,
          addLabel: 'Add source',
          itemLabel: (index) => `Lead source ${index}`,
          locks: {
            Email: { reason: 'Email intake sets it', fixed: true },
            Website: { reason: 'Used by 3 leads, rename it instead' },
          },
          onChange: (list) => {
            changes.push(list)
            rows.value = list
          },
          ...props,
        }),
    })
    app.config.globalProperties.__ = __
    app.mount(root)
  }

  const items = () => [...root.querySelectorAll('[role="listitem"]')]
  const field = (index) => items()[index].querySelector('input')

  afterEach(() => {
    app?.unmount()
    changes.length = 0
  })

  it('puts a lock with its reason in the remove lane of a locked row', () => {
    mount()
    const [email, website, referral] = items()
    expect(
      email.querySelector('[aria-label="Email intake sets it"]'),
    ).not.toBeNull()
    expect(email.querySelector('button')).toBeNull()
    expect(
      website.querySelector(
        '[aria-label="Used by 3 leads, rename it instead"]',
      ),
    ).not.toBeNull()
    expect(
      referral.querySelector('button[aria-label="Remove Referral"]'),
    ).not.toBeNull()
  })

  it('keeps a fixed row read-only, and lets a used row be renamed', () => {
    mount()
    expect(field(0).hasAttribute('readonly')).toBe(true)
    expect(field(1).hasAttribute('readonly')).toBe(false)
    expect(field(1).getAttribute('aria-label')).toBe('Lead source 2')
  })

  it('removes an unlocked row, and never a locked one', async () => {
    mount()
    items()[2].querySelector('button').click()
    await nextTick()
    expect(changes.at(-1).map((chip) => chip.label)).toEqual([
      'Email',
      'Website',
    ])
    items()[1].dispatchEvent(new Event('contextmenu'))
    await nextTick()
    const remove = menuGroups[1].items[0]
    expect(remove.disabled).toBe(true)
    remove.onClick()
    expect(changes).toHaveLength(1)
  })

  it('has no drag or Move items without canDrag, and both with it', async () => {
    mount()
    expect(items()[2].getAttribute('draggable')).toBe('false')
    expect(menuGroups[0].items.map((item) => item.label)).toEqual(['Rename'])
    app.unmount()

    mount({ canDrag: true })
    expect(items()[2].getAttribute('draggable')).toBe('true')
    expect(menuGroups[0].items.map((item) => item.label)).toEqual([
      'Rename',
      'Move up',
      'Move down',
    ])
    menuGroups[0].items[2].onClick()
    await nextTick()
    expect(rows.value.map((chip) => chip.label)).toEqual([
      'Website',
      'Email',
      'Referral',
    ])
  })

  it('adds an empty row at the end', async () => {
    mount()
    root.querySelector('button[label="Add source"]').click()
    await nextTick()
    expect(changes.at(-1).map((chip) => [chip.name, chip.label])).toEqual([
      ['Email', 'Email'],
      ['Website', 'Website'],
      ['Referral', 'Referral'],
      [null, ''],
    ])
  })

  it('draws a colour dot only when given colours', () => {
    mount()
    expect(root.querySelector('svg')).toBeNull()
    app.unmount()
    mount({ colors: new Map() })
    expect(root.querySelectorAll('svg')).toHaveLength(3)
  })
})
