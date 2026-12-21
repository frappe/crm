import { afterEach, describe, expect, it, vi } from 'vitest'
import { createApp, h, nextTick, reactive } from 'vue'

const passThrough = {
  setup:
    (_, { slots }) =>
    () =>
      slots.default?.(),
}
const stub = (tag) => ({
  inheritAttrs: false,
  setup:
    (_, { attrs, slots }) =>
    () =>
      h(tag, attrs, slots.default?.()),
})

const CONFIG = {
  title: 'Contact us',
  route: 'contact-us',
  document_type: 'CRM Lead',
  description: 'Say hi',
  submit_button_label: 'Send',
  published: 1,
  fields: [
    { fieldname: 'section_break_a', fieldtype: 'Section Break', label: 'You' },
    {
      fieldname: 'first_name',
      label: 'First Name',
      fieldtype: 'Data',
      reqd: 1,
    },
    { fieldname: 'column_break_b', fieldtype: 'Column Break' },
    {
      fieldname: 'email',
      label: 'Email',
      fieldtype: 'Data',
      placeholder: 'you@example.com',
      depends_on: 'eval:1',
    },
  ],
  hidden_fields: [
    { fieldname: 'status', label: 'Status', fieldtype: 'Data', default: 'New' },
  ],
}
const CATALOG = [
  { fieldname: 'first_name', label: 'First Name', fieldtype: 'Data', reqd: 1 },
  { fieldname: 'email', label: 'Email', fieldtype: 'Data' },
  { fieldname: 'organization', label: 'Organization', fieldtype: 'Data' },
]

const stage = vi.hoisted(() => ({ props: null, emit: null }))
const call = vi.hoisted(() => vi.fn())

vi.mock('frappe-ui', () => ({
  Badge: stub('span'),
  Button: stub('button'),
  FormControl: stub('div'),
  Switch: stub('div'),
  TextInput: stub('div'),
  Tabs: {
    props: ['tabs'],
    setup:
      (props, { slots }) =>
      () =>
        h('div', slots['tab-panel']?.({ tab: props.tabs[0] })),
  },
  call,
  frappeRequest: vi.fn(async () => ({ guest_can_select: true })),
  toast: { info: vi.fn(), success: vi.fn(), error: vi.fn() },
  createResource: (options) => {
    const resource = reactive({
      data: null,
      reload: async () => {
        resource.data = CATALOG
      },
    })
    if (options.auto) queueMicrotask(() => options.onSuccess(CONFIG))
    return resource
  },
}))
vi.mock('@/components/FormEditor/FormEditorStage.vue', () => ({
  default: {
    props: ['model', 'catalog', 'toRow'],
    emits: ['removed', 'added'],
    setup(props, { emit }) {
      stage.props = props
      stage.emit = emit
      return () => h('div', { 'data-stage': '' })
    },
  },
}))
vi.mock('@/components/Settings/Forms/FieldRules.vue', () => ({
  default: passThrough,
}))
vi.mock('@/stores/global', () => ({
  globalStore: () => ({ $dialog: vi.fn() }),
}))
vi.mock('@framework/ui/telemetry', () => ({
  useTelemetry: () => ({ capture: vi.fn() }),
}))
vi.mock('@/utils', () => ({ copyToClipboard: vi.fn() }))

const { default: FormBuilderPanel } = await import(
  '@/components/Settings/Forms/FormBuilderPanel.vue'
)
const { removeFromForm } = await import('@/components/FormEditor/formModel')

let app
let panel
afterEach(() => app?.unmount())

async function mount() {
  const root = document.createElement('div')
  app = createApp({
    render: () =>
      h(FormBuilderPanel, {
        name: 'WF-1',
        ref: (instance) => (panel = instance),
      }),
  })
  app.config.globalProperties.__ = (text, args = []) =>
    text.replace(/{(\d)}/g, (_, i) => args[i])
  globalThis.__ = app.config.globalProperties.__
  app.mount(root)
  await new Promise((resolve) => setTimeout(resolve))
  await nextTick()
}

describe('Settings form builder on the form editor', () => {
  it('opens the saved form as sections, columns and hidden values', async () => {
    await mount()
    const model = stage.props.model
    expect(model.title).toBe('Contact us')
    expect(model.submitLabel).toBe('Send')
    expect(model.sections).toHaveLength(1)
    expect(model.sections[0].label).toBe('You')
    expect(model.sections[0].columns.map((c) => c.keys)).toEqual([
      ['first_name'],
      ['email'],
    ])
    expect(model.hidden.map((h) => h.fieldname)).toEqual(['status'])
    expect(panel.dirty).toBe(false)
  })

  it('saves the edited layout and keeps each field’s own settings', async () => {
    await mount()
    call.mockResolvedValue({ route: 'contact-us' })
    stage.props.model.sections[0].label = 'About you'
    await nextTick()
    expect(panel.dirty).toBe(true)
    await panel.save()
    const { form } = call.mock.calls.at(-1)[1]
    expect(form.submit_button_label).toBe('Send')
    expect(form.fields.map((f) => [f.fieldtype, f.label])).toEqual([
      ['Section Break', 'About you'],
      ['Data', 'First Name'],
      ['Column Break', undefined],
      ['Data', 'Email'],
    ])
    expect(form.fields[3]).toMatchObject({
      placeholder: 'you@example.com',
      depends_on: 'eval:1',
    })
  })

  it('gives a field the record needs a hidden value when it leaves the form', async () => {
    await mount()
    const model = stage.props.model
    const row = model.rows.find((r) => r.fieldname === 'first_name')
    expect(row.mandatory).toBe(true)
    expect(removeFromForm(model, 'first_name')).toBe(true)
    stage.emit('removed', row)
    await nextTick()
    expect(model.hidden.map((h) => h.fieldname)).toEqual([
      'status',
      'first_name',
    ])
  })
})
