// A call's note from the Inbox pane's call card (components/Inbox/InboxCalls.vue):
// Add a note / Edit note in the card's menu, the editor on the card, and the save.
import { afterEach, describe, expect, it, vi } from 'vitest'
import { createApp, defineComponent, h, nextTick, reactive } from 'vue'

const call = vi.fn()
const toast = { error: vi.fn() }
vi.mock('frappe-ui', async (importOriginal) => ({
  ...(await importOriginal()),
  call: (...args) => call(...args),
  toast,
}))

// the card's menu groups as ActionContextMenu last got them (one call per test)
let menu = []
vi.mock('@/components/ContextMenu/ActionContextMenu.vue', () => ({
  default: defineComponent({
    props: { groups: Array },
    setup(props, { slots }) {
      return () => {
        menu = props.groups
        return h('div', slots.default?.())
      }
    },
  }),
}))
vi.mock('@/components/DropdownSheet.vue', () => ({
  default: defineComponent({
    setup:
      (_, { slots }) =>
      () =>
        slots.default?.(),
  }),
}))
vi.mock('@/components/Activities/AudioPlayer.vue', () => ({
  default: defineComponent({ setup: () => () => h('audio') }),
}))
vi.mock('@/components/Inbox/PersonHoverCard.vue', () => ({
  default: defineComponent({
    setup:
      (_, { slots }) =>
      () =>
        slots.default?.(),
  }),
}))
// the editor: a plain contenteditable that reports its text as the content
vi.mock('@/components/RichTextField.vue', () => ({
  default: defineComponent({
    props: { content: String },
    emits: ['change'],
    setup(props, { emit }) {
      return () =>
        h('div', [
          h('div', {
            contenteditable: true,
            'data-editor': '',
            innerHTML: props.content,
            onInput: (event) => emit('change', event.target.innerHTML),
          }),
        ])
    },
  }),
}))
vi.mock('@/composables/telephony', () => ({ callEnabled: { value: false } }))
vi.mock('@/composables/phone', () => ({ isPhone: { value: false } }))
vi.mock('@/composables/useLongPress', () => ({ useLongPress: () => {} }))
vi.mock('@/stores/global', () => ({
  globalStore: () => ({ makeCall: vi.fn() }),
}))
vi.mock('@/data/recordActivities', () => ({ openActivityForm: vi.fn() }))
vi.mock('@/utils/recordDialogOpen', () => ({ openRecordDialog: vi.fn() }))
vi.mock('vue-router', async (importOriginal) => ({
  ...(await importOriginal()),
  useRouter: () => ({}),
}))
vi.mock('@/components/ContextMenu/actionMenu', () => ({
  menuOptions: () => [],
}))

const { default: InboxCalls } = await import(
  '@/components/Inbox/InboxCalls.vue'
)

const NOTE = { name: 'NOTE-1', content: '<p>Wants a demo</p>' }

function callRow(name, { note, status = 'Completed' } = {}) {
  return {
    timestamp: '2026-12-21 10:00:00',
    data: {
      name,
      type: 'Incoming',
      status,
      from: '+911234',
      to: '+919876',
      note: note?.name,
      creation: '2026-12-21 10:00:00',
    },
  }
}

let app, root
function mount({
  calls,
  notes = [],
  record = { doctype: 'CRM Lead', name: 'L-1' },
}) {
  const state = reactive({ calls, notes, changed: 0 })
  root = document.createElement('div')
  document.body.append(root)
  app = createApp(
    defineComponent({
      setup: () => () =>
        h(InboxCalls, {
          calls: state.calls,
          notes: state.notes,
          record,
          onChanged: () => state.changed++,
        }),
    }),
  )
  app.config.globalProperties.__ = globalThis.__
  app.mount(root)
  return state
}

async function settle() {
  for (let i = 0; i < 4; i++) await nextTick()
  await new Promise((resolve) => setTimeout(resolve, 0))
}

function menuItem(label) {
  return menu[0].items.find((item) => item.label === label)
}

// a menu item runs once the menu has given the focus back (afterMenuCloses)
async function pick(label) {
  menuItem(label).onClick()
  await new Promise((resolve) => setTimeout(resolve, 150))
  await settle()
}

function button(label) {
  return [...root.querySelectorAll('button')].find(
    (element) => element.textContent.trim() === label,
  )
}

async function type(html) {
  const editor = root.querySelector('[data-editor]')
  editor.innerHTML = html
  editor.dispatchEvent(new Event('input'))
  await settle()
}

afterEach(() => {
  app?.unmount()
  root?.remove()
  call.mockReset()
  menu = []
})

describe('InboxCalls call note', () => {
  it('adds a note from the menu, saves it to the call log and keeps it on the card', async () => {
    const state = mount({ calls: [callRow('CALL-1')] })
    await settle()
    expect(menuItem('Edit note')).toBeUndefined()

    await pick('Add a note')
    expect(document.activeElement).toBe(root.querySelector('[data-editor]'))
    expect(button('Save').disabled).toBe(true)

    call.mockResolvedValue({ name: 'NOTE-9' })
    await type('<p>Call again Friday</p>')
    button('Save').click()
    await settle()

    expect(call).toHaveBeenCalledWith(
      'crm.api.integrations.telephony.add_note_to_call_log',
      { call_sid: 'CALL-1', note: { content: '<p>Call again Friday</p>' } },
    )
    expect(state.changed).toBe(1)
    expect(root.querySelector('[data-editor]')).toBeNull()
    expect(root.textContent).toContain('Call again Friday')
    expect(menuItem('Edit note')).toBeDefined()
  })

  it("edits the call's note by its name", async () => {
    mount({
      calls: [callRow('CALL-1', { note: NOTE })],
      notes: [{ data: NOTE }],
    })
    await settle()

    await pick('Edit note')
    call.mockResolvedValue(NOTE)
    await type('<p>Wants a demo on Monday</p>')
    button('Save').click()
    await settle()

    expect(call.mock.calls[0][1].note).toEqual({
      name: 'NOTE-1',
      content: '<p>Wants a demo on Monday</p>',
    })
  })

  it('a reload with the old text keeps the saved note until it brings the new one', async () => {
    const state = mount({
      calls: [callRow('CALL-1', { note: NOTE })],
      notes: [{ data: NOTE }],
    })
    await settle()
    await pick('Edit note')
    call.mockResolvedValue(NOTE)
    await type('<p>Wants a demo on Monday</p>')
    button('Save').click()
    await settle()

    state.notes = [{ data: { ...NOTE } }]
    await settle()
    expect(root.textContent).toContain('Wants a demo on Monday')

    state.notes = [{ data: { ...NOTE, content: '<p>Edited elsewhere</p>' } }]
    await settle()
    expect(root.textContent).toContain('Wants a demo on Monday')

    state.notes = [
      { data: { ...NOTE, content: '<p>Wants a demo on Monday</p>' } },
    ]
    await settle()
    state.notes = [{ data: { ...NOTE, content: '<p>Edited elsewhere</p>' } }]
    await settle()
    expect(root.textContent).toContain('Edited elsewhere')
  })

  it('Cancel leaves the note as it was', async () => {
    const state = mount({
      calls: [callRow('CALL-1', { note: NOTE })],
      notes: [{ data: NOTE }],
    })
    await settle()
    await pick('Edit note')
    await type('<p>Something else</p>')
    button('Cancel').click()
    await settle()

    expect(call).not.toHaveBeenCalled()
    expect(state.changed).toBe(0)
    expect(root.textContent).toContain('Wants a demo')
  })

  it('keeps the editor open with a toast when the save fails', async () => {
    mount({ calls: [callRow('CALL-1')] })
    await settle()
    await pick('Add a note')
    call.mockRejectedValue({ messages: ['Not permitted'] })
    await type('<p>Note</p>')
    button('Save').click()
    await settle()

    expect(toast.error).toHaveBeenCalledWith('Not permitted')
    expect(root.querySelector('[data-editor]')).not.toBeNull()
  })

  it('a missed call with a note opens to show it', async () => {
    mount({
      calls: [callRow('CALL-1', { note: NOTE, status: 'No Answer' })],
      notes: [{ data: NOTE }],
    })
    await settle()
    expect(root.textContent).not.toContain('Wants a demo')

    root.querySelector('[role="button"]').click()
    await settle()
    expect(root.textContent).toContain('Wants a demo')
  })

  it("an Unmatched sender's call has no note or task", async () => {
    mount({ calls: [callRow('CALL-1')], record: null })
    await settle()

    expect(menuItem('Add a note')).toBeUndefined()
    expect(menuItem('Create a task')).toBeUndefined()
  })

  it('opens the editor at once, so it scrolls into view as it takes the focus', async () => {
    mount({ calls: [callRow('CALL-1'), callRow('CALL-2', { note: NOTE })] })
    await pick('Add a note')
    const row = root.querySelector('[data-editor]').closest('.smooth-height')
    expect(row.classList.contains('is-moving')).toBe(false)
    expect(row.style.height).toBe('')
  })

  it('opens a call with a note on a click, and names the customer only on a deal', async () => {
    const calls = [callRow('CALL-1', { note: NOTE })]
    const notes = [{ data: NOTE }]
    mount({ calls, notes })
    const head = root.querySelector('[data-call-head="CALL-1"]')
    expect(head.getAttribute('aria-expanded')).toBe('false')
    head.click()
    await settle()
    expect(head.getAttribute('aria-expanded')).toBe('true')
    expect(root.textContent).toContain('Wants a demo')
    expect(root.textContent).not.toContain('+911234')
    app.unmount()
    mount({ calls, notes, record: { doctype: 'CRM Deal', name: 'D-1' } })
    expect(root.textContent).toContain('+911234 called')
  })
})
