import { afterEach, describe, expect, it, vi } from 'vitest'
import { createApp, h, nextTick, reactive } from 'vue'

// draws a control as its tag with its attributes, and its default slot
const stub = (tag) => ({
  inheritAttrs: false,
  setup:
    (_, { attrs, slots }) =>
    () =>
      h(tag, attrs, slots.default?.()),
})
const passThrough = {
  setup:
    (_, { slots }) =>
    () =>
      slots.default?.(),
}
const Dialog = {
  props: ['open'],
  setup:
    (props, { slots }) =>
    () =>
      props.open ? h('div', { role: 'dialog' }, slots.default?.()) : null,
}
Dialog.Title = stub('h2')
// the right-click menu's options, as the card last set them
const menu = vi.hoisted(() => ({ options: [] }))
const ContextMenu = {
  props: ['options'],
  setup(props, { slots }) {
    return () => {
      menu.options = props.options
      return slots.default?.()
    }
  },
}

vi.mock('frappe-ui', () => ({
  BottomSheet: passThrough,
  Button: stub('button'),
  ContextMenu,
  Dialog,
  Dropdown: passThrough,
  Popover: {
    setup:
      (_, { slots }) =>
      () =>
        h('div', [slots.trigger?.(), slots.default?.()]),
  },
  Select: stub('div'),
  Switch: stub('div'),
  TabButtons: stub('div'),
  TextInput: stub('div'),
  Tooltip: passThrough,
  createResource: () => reactive({ data: null }),
}))
vi.mock('@/composables/settings', async () => {
  const { ref } = await import('vue')
  return { isMobileView: ref(false) }
})
vi.mock('vuedraggable', () => ({
  default: {
    props: ['list'],
    setup:
      (props, { slots }) =>
      () =>
        h('div', [
          ...props.list.map((element) => slots.item({ element })),
          slots.footer?.(),
        ]),
  },
}))

const { default: FormEditorDialog } = await import(
  '@/components/FormEditor/FormEditorDialog.vue'
)
const { createDraft } = await import(
  '@/components/FlowSetup/pieces/form/formDraft'
)

const CATALOG = [
  { fieldname: 'first_name', label: 'First Name', fieldtype: 'Data', reqd: 1 },
  { fieldname: 'email', label: 'Email', fieldtype: 'Data', options: 'Email' },
  { fieldname: 'organization', label: 'Organization', fieldtype: 'Data' },
]
const HIDDEN = [
  { fieldname: 'status', label: 'Status', fieldtype: 'Data', default: 'New' },
]

let app
let root
afterEach(() => {
  app?.unmount()
  document.body.innerHTML = ''
})

function mountEditor() {
  const state = reactive({
    open: true,
    draft: createDraft(CATALOG, HIDDEN),
    closed: 0,
  })
  root = document.createElement('div')
  document.body.append(root)
  app = createApp({
    render: () =>
      h(FormEditorDialog, {
        open: state.open,
        draft: state.draft,
        catalog: CATALOG,
        fieldNoun: 'Lead field',
        lockedHint: 'Every lead needs this field',
        'onUpdate:open': (value) => {
          state.open = value
          if (!value) state.closed++
        },
        'onUpdate:draft': (value) => (state.draft = value),
      }),
  })
  app.config.globalProperties.__ = __
  app.mount(root)
  return state
}

const button = (label) => root.querySelector(`button[label="${label}"]`)
const field = (key) => root.querySelector(`[data-key="${key}"]`)
const esc = () =>
  root
    .querySelector('[role=dialog] > div')
    .dispatchEvent(
      new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }),
    )

describe('form editor dialog', () => {
  it('hands the edited copy back on Done', async () => {
    const state = mountEditor()
    const before = state.draft
    field('email').click()
    await nextTick()
    root.querySelector('button[label="Remove from form"]').click()
    await nextTick()
    expect(state.draft).toBe(before)
    button('Done').click()
    await nextTick()
    expect(state.draft).not.toBe(before)
    expect(state.draft.sections[0].columns[0].keys).toEqual(['first_name'])
    expect(before.sections[0].columns[0].keys).toEqual(['first_name', 'email'])
    expect(state.open).toBe(false)
  })

  it('leaves the draft as it was on Cancel', async () => {
    const state = mountEditor()
    const before = JSON.stringify(state.draft)
    field('email').click()
    await nextTick()
    root.querySelector('button[label="Remove from form"]').click()
    button('Cancel').click()
    await nextTick()
    expect(state.open).toBe(false)
    expect(JSON.stringify(state.draft)).toBe(before)
  })

  it('switches the panel with the selection; Esc goes back to Form, then cancels', async () => {
    const state = mountEditor()
    expect(root.textContent).toContain('Click a field to edit it.')
    field('email').click()
    await nextTick()
    expect(field('email').getAttribute('aria-pressed')).toBe('true')
    expect(root.textContent).toContain('Lead field')
    expect(button('Remove from form')).not.toBeNull()

    esc()
    await nextTick()
    expect(button('Remove from form')).toBeNull()
    expect(root.textContent).toContain('Click a field to edit it.')
    expect(state.closed).toBe(0)

    esc()
    await nextTick()
    expect(state.closed).toBe(1)
  })

  it('keeps a field the doctype requires on the form', async () => {
    mountEditor()
    field('first_name').click()
    await nextTick()
    expect(button('Remove from form').hasAttribute('disabled')).toBe(true)
    field('first_name').dispatchEvent(
      new KeyboardEvent('keydown', { key: 'Delete', bubbles: true }),
    )
    await nextTick()
    expect(field('first_name')).not.toBeNull()
  })

  it('offers a new field with its guessed type in Add field, and adds it selected', async () => {
    mountEditor()
    const search = root.querySelector('input[aria-label="Search fields"]')
    expect(root.textContent).toContain('Organization')
    search.value = 'Budget'
    search.dispatchEvent(new Event('input'))
    await nextTick()
    const options = [...root.querySelectorAll('[role=option]')]
    expect(options[0].textContent).toContain('New field “Budget”')
    expect(
      options[0]
        .querySelector('[aria-label="Field type"]')
        .getAttribute('modelvalue'),
    ).toBe('number')
    expect(root.textContent).toContain('No Lead field matches “Budget”')

    search.dispatchEvent(
      new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }),
    )
    await nextTick()
    const added = root.querySelector('[data-key^="new-"]')
    expect(added.getAttribute('aria-pressed')).toBe('true')
    expect(added.textContent).toContain('Number')
  })

  it('makes a new field from “New field…” before anything is typed', async () => {
    mountEditor()
    const search = root.querySelector('input[aria-label="Search fields"]')
    const first = root.querySelector('[role=option]')
    expect(first.textContent).toContain('New field…')
    first.click()
    await nextTick()
    expect(search.getAttribute('aria-label')).toBe('New field label')
    expect(root.textContent).toContain('Type the new field’s label')
    search.value = 'Company size'
    search.dispatchEvent(new Event('input'))
    await nextTick()
    const options = [...root.querySelectorAll('[role=option]')]
    expect(options).toHaveLength(1)
    expect(options[0].textContent).toContain('New field “Company size”')
    search.dispatchEvent(
      new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }),
    )
    await nextTick()
    expect(root.querySelector('[data-key^="new-"]').textContent).toContain(
      'Company size',
    )
  })

  it('renames a field in place on double-click; Esc keeps the old label', async () => {
    const state = mountEditor()
    field('email').dispatchEvent(new MouseEvent('dblclick', { bubbles: true }))
    await nextTick()
    let input = field('email').querySelector('input')
    input.value = 'Work email'
    input.dispatchEvent(new Event('input'))
    input.dispatchEvent(
      new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }),
    )
    await nextTick()
    expect(field('email').querySelector('input')).toBeNull()
    expect(field('email').textContent).toContain('Work email')

    field('email').dispatchEvent(new MouseEvent('dblclick', { bubbles: true }))
    await nextTick()
    input = field('email').querySelector('input')
    input.value = 'Mail'
    input.dispatchEvent(new Event('input'))
    input.dispatchEvent(
      new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }),
    )
    await nextTick()
    expect(field('email').textContent).toContain('Work email')
    expect(state.closed).toBe(0)
  })

  it('shows an untitled section’s placeholder at rest, and subtle add buttons', () => {
    mountEditor()
    const title = root.querySelector('[aria-label="Untitled section"]')
    const placeholder = [...title.querySelectorAll('span')].find(
      (span) => span.textContent.trim() === 'Add a section title',
    )
    expect(placeholder.className).not.toContain('opacity-0')
    expect(button('Add field').getAttribute('variant')).toBe('subtle')
    expect(button('Add section').getAttribute('variant')).toBe('subtle')
  })

  it('opens the right-clicked part’s menu: a field’s, then a section’s', async () => {
    const state = mountEditor()
    const labels = () =>
      menu.options.flatMap((entry) => entry.options.map((item) => item.label))
    field('email').dispatchEvent(
      new MouseEvent('contextmenu', { bubbles: true }),
    )
    await nextTick()
    expect(labels()).toEqual(['Edit', 'Rename', 'Move up', 'Remove from form'])
    expect(field('email').getAttribute('aria-pressed')).toBe('true')

    root
      .querySelector('[aria-label="Untitled section"]')
      .dispatchEvent(new MouseEvent('contextmenu', { bubbles: true }))
    await nextTick()
    expect(labels()).toContain('Columns')
    const columns = menu.options
      .flatMap((entry) => entry.options)
      .find((item) => item.label === 'Columns')
    columns.submenu[1].onClick()
    button('Done').click()
    await nextTick()
    expect(state.draft.sections[0].columns).toHaveLength(2)
  })
})
