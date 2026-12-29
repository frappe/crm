import { createApp, h, nextTick } from 'vue'

// export_query is POST-only (frappe/frappe#49119): each list's Export posts its arguments
vi.mock('frappe-ui', () => ({
  toast: { error: () => {} },
  call: () => {},
  Dialog: {
    props: ['actions'],
    setup:
      (props, { slots }) =>
      () =>
        h('div', [
          slots.default?.(),
          props.actions.map((action) =>
            h('button', { onClick: action.onClick }, action.label),
          ),
        ]),
  },
  FormControl: {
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
  },
}))
vi.mock('@/stores/session', () => ({
  sessionStore: () => ({ user: 'jane@example.com' }),
}))

const { exportList } = await import('@/utils/genericListView')
const { default: GenericExportModal } = await import(
  '@/components/ListViews/GenericExportModal.vue'
)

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

function posted() {
  const [url, init] = fetch.mock.calls[0]
  expect(url).toBe('/api/method/frappe.desk.reportview.export_query')
  expect(init.method).toBe('POST')
  expect(init.headers).toEqual({ 'X-Frappe-CSRF-Token': 'token-1' })
  return Object.fromEntries(init.body)
}

describe('exportList', () => {
  it('posts the list as a report view export', async () => {
    await exportList({
      doctype: 'CRM Deal',
      fileType: 'CSV',
      columns: [{ key: 'name' }, { key: 'status' }],
      filters: { status: ['=', 'Won'] },
      orderBy: 'modified desc',
      pageLength: 20,
      selection: ['CRM-DEAL-1'],
    })
    expect(posted()).toEqual({
      file_format_type: 'CSV',
      title: 'CRM Deal',
      doctype: 'CRM Deal',
      fields: '["name","status"]',
      filters: '{"status":["=","Won"]}',
      order_by: 'modified desc',
      page_length: '20',
      start: '0',
      view: 'Report',
      with_comment_count: '1',
      selected_items: '["CRM-DEAL-1"]',
    })
  })

  it('sends no selected_items when no row is selected', async () => {
    await exportList({
      doctype: 'Contact',
      fileType: 'Excel',
      columns: [],
      filters: {},
      orderBy: '',
      pageLength: 0,
    })
    expect(posted()).not.toHaveProperty('selected_items')
  })
})

describe('the generic list Export dialog', () => {
  function render(props = {}) {
    const root = document.createElement('div')
    const app = createApp({
      render: () =>
        h(GenericExportModal, {
          modelValue: true,
          doctype: 'Contact',
          filters: { owner: '@me', company_name: ['like', '%Acme%'] },
          columns: [{ key: 'full_name' }, { key: 'email_id' }],
          orderBy: 'modified desc',
          pageLength: 20,
          total: 120,
          ...props,
        }),
    })
    app.config.globalProperties.__ = globalThis.__
    app.mount(root)
    return { root, unmount: () => app.unmount() }
  }
  const download = (root) => root.querySelector('button').click()

  it('posts an Excel export of the filtered page', async () => {
    const { root, unmount } = render()
    download(root)
    await nextTick()
    expect(posted()).toMatchObject({
      file_format_type: 'Excel',
      doctype: 'Contact',
      fields: '["full_name","email_id"]',
      filters: '{"owner":"jane@example.com","company_name":["like","%Acme%"]}',
      order_by: 'modified desc',
      page_length: '20',
    })
    unmount()
  })

  it('posts a CSV of the selected rows', async () => {
    const { root, unmount } = render({ selection: ['C-1', 'C-2'] })
    const select = root.querySelector('[data-type="select"]')
    select.value = 'CSV'
    select.dispatchEvent(new Event('change'))
    await nextTick()
    download(root)
    await nextTick()
    expect(posted()).toMatchObject({
      file_format_type: 'CSV',
      selected_items: '["C-1","C-2"]',
    })
    unmount()
  })

  it('posts every record when export all is checked on a capped total', async () => {
    const { root, unmount } = render({
      selection: ['C-1'],
      totalCapped: true,
    })
    root.querySelector('[data-type="checkbox"]').click()
    await nextTick()
    download(root)
    await nextTick()
    const body = posted()
    expect(body.page_length).toBe('0')
    expect(body).not.toHaveProperty('selected_items')
    unmount()
  })
})
