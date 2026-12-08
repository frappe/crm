import { createApp, h, nextTick, ref } from 'vue'

const isPhone = ref(false)
vi.mock('@/composables/phone', () => ({ isPhone, useBackClose: () => {} }))
vi.mock('@/composables/breakdown', () => ({
  breakdownOpen: ref(true),
  closeBreakdown: () => Promise.resolve(),
}))
vi.mock('@/utils/doctypeRoutes', () => ({ getDoctypeLabel: () => 'Deals' }))
const postDownload = vi.fn()
// the ⋯ menu's options as last drawn
let menuOptions = []
vi.mock('@/utils', () => ({ postDownload }))
// the setup line draws its #actions slot after Totals
vi.mock('@/components/SheetDialog.vue', () => ({
  default: {
    setup:
      (_, { slots }) =>
      () =>
        h('div', slots.default?.()),
  },
}))
vi.mock('@/components/GroupSummarySetup.vue', () => ({
  default: {
    setup:
      (_, { slots }) =>
      () =>
        h('section', { 'data-setup': '' }, slots.actions?.()),
  },
}))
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
            'data-menu': props.options.map((o) => o.label),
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

const moreMenu = (root) => root.querySelector('[data-menu]')
const exportItem = () => menuOptions.find((o) => o.label === 'Export')

describe('Breakdown ⋯ menu', () => {
  it('ends the setup line and offers Export › Excel, CSV', () => {
    const menu = moreMenu(render())
    expect(menu.closest('[data-setup]')).not.toBeNull()
    expect(menu.dataset.menu).toBe('Export')
    expect(menu.querySelector('button').getAttribute('aria-label')).toBe(
      'More options',
    )
    expect(exportItem().submenu.map((o) => o.label)).toEqual(['Excel', 'CSV'])
  })

  it('posts the export with the dialog title and the list filters', () => {
    render()
    exportItem()
      .submenu.find((o) => o.label === 'CSV')
      .onClick()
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
    expect(moreMenu(render({ settings: null }))).toBeNull()
  })

  it('is hidden without the right to export', () => {
    expect(moreMenu(render({ canExport: false }))).toBeNull()
  })

  it('is hidden for groups by assignee, which a report cannot export', () => {
    const settings = { fields: ['_assign'], aggregates: [] }
    expect(moreMenu(render({ settings }))).toBeNull()
  })

  it('sits next to the setup button on a phone', async () => {
    isPhone.value = true
    const root = render()
    await nextTick()
    const menu = moreMenu(root)
    expect(root.querySelectorAll('[data-menu]')).toHaveLength(1)
    expect(menu.closest('[data-setup]')).toBeNull()
    expect(menu.nextElementSibling.getAttribute('aria-label')).toBe(
      'Edit breakdown',
    )
  })
})
