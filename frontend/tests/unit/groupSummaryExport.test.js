import { createApp, h, nextTick, ref } from 'vue'

const isPhone = ref(false)
vi.mock('@/composables/phone', () => ({ isPhone, useBackClose: () => {} }))
vi.mock('@/composables/breakdown', () => ({
  breakdownOpen: ref(true),
  closeBreakdown: () => Promise.resolve(),
}))
vi.mock('@/utils/doctypeRoutes', () => ({ getDoctypeLabel: () => 'Deals' }))
const postDownload = vi.fn()
// the export menu's options as last drawn
let menuOptions = []
vi.mock('@/utils', () => ({ postDownload }))
const slots = (name) => ({
  default: {
    name,
    setup:
      (_, { slots }) =>
      () =>
        h('div', [slots.default?.(), slots.actions?.()]),
  },
})
vi.mock('@/components/SheetDialog.vue', () => slots('SheetDialog'))
vi.mock('@/components/GroupSummarySetup.vue', () => slots('GroupSummarySetup'))
vi.mock('@/components/GroupSummaryTable.vue', () => ({
  default: { render: () => null },
}))
vi.mock('@/components/ListViews/EmptyState.vue', () => ({
  default: { render: () => null },
}))
vi.mock('@/components/DropdownSheet.vue', () => ({
  default: {
    props: ['options'],
    setup:
      (props, { slots }) =>
      () =>
        h(
          'div',
          {
            'data-export': props.options.map((o) => o.label),
            ref: () => (menuOptions = props.options),
          },
          [slots.default?.()],
        ),
  },
}))
vi.mock('frappe-ui', () => ({ BottomSheet: { render: () => null } }))

// the app registers frappe-ui's Button globally
const Button = {
  props: ['label', 'ariaLabel'],
  setup: (props) => () =>
    h('button', { 'aria-label': props.ariaLabel }, props.label),
}

const { default: GroupSummaryDialog } = await import(
  '@/components/GroupSummaryDialog.vue'
)

const byStatus = {
  fields: ['status'],
  aggregates: [{ function: 'count' }, { function: 'sum', fieldname: 'amount' }],
}

let app = null
afterEach(() => {
  app?.unmount()
  isPhone.value = false
  postDownload.mockClear()
})

function render(props) {
  const root = document.createElement('div')
  app = createApp({
    render: () =>
      h(GroupSummaryDialog, {
        doctype: 'CRM Deal',
        settings: byStatus,
        filters: { status: 'Won' },
        canExport: true,
        ...props,
      }),
  })
  app.config.globalProperties.__ = globalThis.__
  app.component('Button', Button)
  app.mount(root)
  return root
}

const exportMenu = (root) => root.querySelector('[data-export]')

describe('Breakdown export', () => {
  it('offers Excel and CSV once the list is grouped', () => {
    const menu = exportMenu(render())
    expect(menu.dataset.export).toBe('Excel,CSV')
    expect(menu.textContent).toBe('Export')
  })

  it('posts the export with the dialog title and the list filters', () => {
    render()
    menuOptions.find((o) => o.label === 'CSV').onClick()
    expect(postDownload).toHaveBeenCalledWith(
      'frappe.desk.reportview.export_query',
      expect.objectContaining({
        file_format_type: 'CSV',
        title: 'Deals by status',
        doctype: 'CRM Deal',
        filters: JSON.stringify({ status: 'Won' }),
        group_by: 'status',
      }),
    )
  })

  it('is hidden before a field is picked', () => {
    expect(exportMenu(render({ settings: null }))).toBeNull()
  })

  it('is hidden without the right to export', () => {
    expect(exportMenu(render({ canExport: false }))).toBeNull()
  })

  it('is hidden for groups by assignee, which a report cannot export', () => {
    const settings = { fields: ['_assign'], aggregates: [] }
    expect(exportMenu(render({ settings }))).toBeNull()
  })

  it('is an icon next to the setup button on a phone', async () => {
    isPhone.value = true
    const root = render()
    await nextTick()
    const button = exportMenu(root).querySelector('button')
    expect(button.getAttribute('aria-label')).toBe('Export')
    expect(button.nextElementSibling).toBeNull()
    expect(exportMenu(root).nextElementSibling.getAttribute('aria-label')).toBe(
      'Edit breakdown',
    )
  })
})
