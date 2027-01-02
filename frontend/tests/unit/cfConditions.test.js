import { createApp, h, reactive, nextTick } from 'vue'

vi.mock('@/components/ConditionsFilter/filterableFields', () => ({
  filterableFields: {
    data: [
      {
        label: 'Status',
        value: 'status',
        fieldname: 'status',
        fieldtype: 'Data',
      },
      {
        label: 'Priority',
        value: 'priority',
        fieldname: 'priority',
        fieldtype: 'Data',
      },
    ],
    submit: () => {},
  },
}))

const { default: CFConditions } = await import(
  '@/components/ConditionsFilter/CFConditions.vue'
)

function mountEditor(conditions) {
  const host = document.createElement('div')
  const app = createApp({
    render: () =>
      h(CFConditions, { conditions, isChild: true, doctype: 'CRM Lead' }),
  })
  app.config.globalProperties.__ = globalThis.__
  app.mount(host)
  return () =>
    [...host.querySelectorAll('input')].map((el) => el.value).filter(Boolean)
}

describe('CFConditions', () => {
  it('shows the surviving condition after an earlier one is removed', async () => {
    const conditions = reactive([
      ['status', '==', 'Open'],
      'and',
      ['priority', '==', 'High'],
    ])
    const values = mountEditor(conditions)
    await nextTick()
    expect(values()).toContain('Open')

    conditions.splice(0, 2)
    await nextTick()
    expect(values()).toContain('High')
    expect(values()).not.toContain('Open')
  })
})
