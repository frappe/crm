// Home's Team workload filters on the kit Filter; its Leads and deals switch
// sits on the subtitle line
import { createApp, defineComponent, h, nextTick, reactive, ref } from 'vue'

const filterProps = ref(null)
vi.mock('@framework/ui/components/Filter', () => ({
  Filter: defineComponent({
    props: ['modelValue', 'doctype', 'fields'],
    emits: ['update:modelValue'],
    setup(props, { emit }) {
      filterProps.value = { props, emit }
      return () => h('div')
    },
  }),
  // the kit adds the standard fields, owner among them
  getFilterableFields: (fields) => [
    { fieldname: 'owner', fieldtype: 'Link', options: 'User' },
    ...fields,
  ],
  parseFilters: (fields, wire) =>
    wire.map(([fieldname, , value]) => ({
      fieldname,
      operator: 'equals',
      value,
    })),
  serializeFilters: (conditions) =>
    conditions
      .filter((condition) => condition.value !== '')
      .map(({ fieldname, value }) => [fieldname, '=', value]),
}))
const field = (fieldname, fieldtype = 'Data') => ({ fieldname, fieldtype })
const fields = {
  'CRM Lead': [
    field('status', 'Link'),
    field('source', 'Link'),
    field('lead_name'),
  ],
  'CRM Deal': [
    field('status', 'Link'),
    field('source', 'Link'),
    field('probability', 'Percent'),
  ],
}
vi.mock('@/stores/meta', () => ({
  getMeta: (doctype) => ({ doctypeMeta: ref({ fields: fields[doctype] }) }),
}))
vi.mock('@/stores/users', () => ({
  usersStore: () => ({ getUser: () => ({ full_name: 'Ann' }) }),
}))
vi.mock('@/composables/homeWidget', () => ({
  useHomeWidget: () => reactive({ data: { rows: [] } }),
}))
vi.mock('@/components/Home/HomeWidget.vue', () => ({
  default: defineComponent({
    setup:
      (props, { slots }) =>
      () =>
        h('div', [slots.subtitle?.(), slots.tabs?.()]),
  }),
}))
const pickers = []
vi.mock('@/components/Home/PeriodPicker.vue', () => ({
  default: defineComponent({
    props: ['period', 'labels', 'title'],
    emits: ['change'],
    setup(props, { emit }) {
      pickers.push({ props, emit })
      return () => h('span')
    },
  }),
}))
vi.mock('@/components/Home/HomeTable.vue', () => ({
  default: { render: () => null },
}))

const { default: TeamOverview } = await import(
  '@/components/Home/Widgets/TeamOverview.vue'
)

function mountWidget(config) {
  const updates = []
  const state = reactive({ config })
  const app = createApp({
    render: () =>
      h(TeamOverview, {
        config: state.config,
        'onUpdate:config': (next) => {
          updates.push(next)
          state.config = next
        },
      }),
  })
  app.config.globalProperties.__ = globalThis.__
  app.mount(document.createElement('div'))
  updates.state = state
  return updates
}

describe('Team workload filter', () => {
  beforeEach(() => (pickers.length = 0))

  it('shows the saved filters, and saves a condition once it has a value', async () => {
    const updates = mountWidget({
      doctype: 'Lead',
      filters: { status: 'Open' },
    })
    await nextTick()
    const { props, emit } = filterProps.value
    expect(props.doctype).toBe('CRM Lead')
    expect(props.fields).toBeUndefined()
    expect(props.modelValue.map((c) => c.fieldname)).toEqual(['status'])

    const half = { fieldname: 'source', operator: 'equals', value: '' }
    emit('update:modelValue', [...props.modelValue, half])
    await nextTick()
    expect(updates).toHaveLength(0)
    emit('update:modelValue', [
      ...props.modelValue.slice(0, 1),
      { ...half, value: 'Web' },
    ])
    await nextTick()
    expect(updates.at(-1).filters).toEqual({ status: 'Open', source: 'Web' })
  })

  it('switches records on the subtitle; Both keeps the shared fields only', async () => {
    const updates = mountWidget({
      doctype: 'Lead',
      filters: { status: 'Open', lead_name: 'Ann', owner: 'ann@example.com' },
    })
    await nextTick()
    const [records] = pickers
    expect(records.props.period).toBe('Lead')
    expect(records.props.labels.Both).toBe('Leads and deals')
    records.emit('change', 'Both')
    await nextTick()
    expect(updates.at(-1)).toMatchObject({
      doctype: 'Both',
      filters: { status: 'Open', owner: 'ann@example.com' },
    })
    expect(filterProps.value.props.fields).toEqual([
      'owner',
      'status',
      'source',
    ])
    expect(filterProps.value.props.modelValue.map((c) => c.fieldname)).toEqual([
      'status',
      'owner',
    ])
  })

  it('shows filters that change from outside, as Cancel in edit mode does', async () => {
    const updates = mountWidget({
      doctype: 'Lead',
      filters: { status: 'Open' },
    })
    await nextTick()
    updates.state.config = { doctype: 'Lead', filters: { source: 'Web' } }
    await nextTick()
    const { props } = filterProps.value
    expect(props.modelValue.map((c) => c.value)).toEqual(['Web'])
    expect(updates).toHaveLength(0)
  })
})
