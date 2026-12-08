import { createApp, h, nextTick, reactive, ref } from 'vue'

// export_query is POST-only (frappe/frappe#49119): the old lists' Export posts its arguments
const stub = { render: () => null }
const dialogs = []
vi.mock('frappe-ui', () => ({
  Combobox: { render: () => null },
  Tooltip: { render: () => null },
  Dropdown: { render: () => null },
  createResource: (options) =>
    reactive({
      ...options,
      data:
        options.url === 'crm.api.doc.get_data'
          ? {
              columns: [{ key: 'name' }, { key: 'status' }],
              total_count: 42,
              page_length: 20,
            }
          : null,
      params: null,
      loading: false,
      reload: () => {},
      fetch: () => {},
      submit: () => {},
    }),
  toast: { error: () => {} },
  call: () => Promise.resolve(),
  usePageMeta: () => {},
}))
vi.mock('vue-router', () => ({
  useRoute: () => reactive({ name: 'Deals', params: {}, query: {} }),
  useRouter: () => ({ push: () => {}, replace: () => {} }),
}))
vi.mock('@/stores/settings', () => ({ getSettings: () => ({ brand: {} }) }))
vi.mock('@/stores/global', () => ({
  globalStore: () => ({ $dialog: () => {}, $socket: null }),
}))
vi.mock('@/stores/views', () => ({
  viewsStore: () => ({
    reload: () => {},
    getDefaultView: () => null,
    getView: () => ({
      name: 'won-deals',
      type: 'list',
      filters: '{"status":["=","Won"],"deal_owner":"@me"}',
      order_by: 'modified desc',
    }),
    getPinnedViews: () => [],
    getPublicViews: () => [],
  }),
}))
vi.mock('@/stores/users', () => ({
  usersStore: () => ({
    isManager: () => false,
    getUser: () => ({ name: 'jane@example.com' }),
  }),
}))
vi.mock('@/stores/organizations', () => ({
  organizationsStore: () => ({ organizations: { reload: () => {} } }),
}))
vi.mock('@/stores/statuses', () => ({
  statusesStore: () => ({
    getLeadStatus: () => ({}),
    getDealStatus: () => ({}),
  }),
}))
vi.mock('@/stores/meta', () => ({ getMeta: () => ({ getFields: () => [] }) }))
vi.mock('@/composables/settings', () => ({ isMobileView: ref(false) }))
vi.mock('@/composables/useCommandPalette', () => ({
  useCommandPaletteContext: () => {},
}))
vi.mock('@/components/CommandPalette/listCommands', () => ({
  filterListCommand: () => null,
  flatFilterCommands: () => [],
  switchViewCommand: () => null,
  useFlatFilterOptions: () => ({}),
}))
vi.mock('@/composables/breakdown', () => ({ openBreakdown: () => {} }))
vi.mock('@/utils/groupSummary', () => ({
  getBreakdownOption: () => ({ label: 'Breakdown' }),
}))
for (const path of [
  '@/components/QuickFilterField.vue',
  '@/components/GroupSummaryDialog.vue',
  '@/components/DropdownSheet.vue',
  '@/components/Modals/ViewModal.vue',
  '@/components/SortBy.vue',
  '@/components/Filter.vue',
  '@/components/GroupBy.vue',
  '@/components/FadedScrollableDiv.vue',
  '@/components/ColumnSettings.vue',
  '@/components/Kanban/KanbanSettings.vue',
  '@/components/Modals/LostReasonModal.vue',
]) {
  vi.doMock(path, () => ({ default: stub }))
}

const { default: ViewControls } = await import('@/components/ViewControls.vue')

let fetch
beforeEach(() => {
  window.csrf_token = 'token-1'
  URL.createObjectURL = () => 'blob:file'
  URL.revokeObjectURL = () => {}
  vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {})
  fetch = vi.fn().mockResolvedValue(new Response('a,b'))
  vi.stubGlobal('fetch', fetch)
})
afterEach(() => {
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
})

function render() {
  const root = document.createElement('div')
  const controls = ref(null)
  const app = createApp({
    render: () => h(ViewControls, { ref: controls, doctype: 'CRM Deal' }),
  })
  app.config.globalProperties.__ = globalThis.__
  app.config.warnHandler = () => {}
  app.component('Button', stub)
  app.component('Dialog', {
    props: ['actions'],
    setup:
      (props, { slots }) =>
      () =>
        h('div', { 'data-dialog': '' }, [
          slots.default?.(),
          props.actions?.map((action) =>
            h('button', { onClick: action.onClick }, action.label),
          ),
        ]),
  })
  app.component('FormControl', {
    props: ['modelValue', 'type'],
    emits: ['update:modelValue'],
    setup:
      (props, { emit }) =>
      () =>
        h('input', {
          'data-type': props.type,
          onChange: (event) => emit('update:modelValue', event.target.value),
          onClick: () => emit('update:modelValue', !props.modelValue),
        }),
  })
  app.mount(root)
  const dialog = root.querySelector('[data-dialog]')
  return {
    controls,
    dialog,
    download: () =>
      [...dialog.querySelectorAll('button')]
        .find((button) => button.textContent === 'Download')
        .click(),
    unmount: () => app.unmount(),
  }
}

function posted() {
  const [url, init] = fetch.mock.calls[0]
  expect(url).toBe('/api/method/frappe.desk.reportview.export_query')
  expect(init.method).toBe('POST')
  expect(init.headers).toEqual({ 'X-Frappe-CSRF-Token': 'token-1' })
  return Object.fromEntries(init.body)
}

describe('the old list Export dialog', () => {
  it('posts an Excel export of the filtered page', async () => {
    const { download, unmount } = render()
    download()
    await nextTick()
    expect(posted()).toEqual({
      file_format_type: 'Excel',
      title: 'CRM Deal',
      doctype: 'CRM Deal',
      fields: '["name","status"]',
      filters: '{"status":["=","Won"],"deal_owner":"jane@example.com"}',
      order_by: 'modified desc',
      page_length: '20',
      start: '0',
      view: 'Report',
      with_comment_count: '1',
    })
    unmount()
  })

  it('posts a CSV of the selected rows', async () => {
    const { controls, dialog, download, unmount } = render()
    controls.value.updateSelections(new Set(['CRM-DEAL-1']))
    const select = dialog.querySelector('[data-type="select"]')
    select.value = 'CSV'
    select.dispatchEvent(new Event('change'))
    await nextTick()
    download()
    await nextTick()
    expect(posted()).toMatchObject({
      file_format_type: 'CSV',
      page_length: '20',
      selected_items: '["CRM-DEAL-1"]',
    })
    unmount()
  })

  it('posts every record when export all is checked', async () => {
    const { controls, dialog, download, unmount } = render()
    controls.value.updateSelections(new Set(['CRM-DEAL-1']))
    dialog.querySelector('[data-type="checkbox"]').click()
    await nextTick()
    download()
    await nextTick()
    const body = posted()
    expect(body.page_length).toBe('42')
    expect(body).not.toHaveProperty('selected_items')
    unmount()
  })
})
