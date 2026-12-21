import { afterEach, describe, expect, it, vi } from 'vitest'
import { createApp, h, nextTick } from 'vue'

// the shared List: a row per record, a cell per column from the `cell` slot
vi.mock('@framework/ui/experimental/List', async () => {
  const { defineComponent, h } = await import('vue')
  const List = defineComponent({
    props: ['rows', 'columns', 'rowKey', 'gutter', 'sort'],
    setup(props, { slots }) {
      return () =>
        h('div', { 'data-slot': 'list', 'data-gutter': props.gutter }, [
          h(
            'div',
            { 'data-slot': 'list-header' },
            props.columns.map((column) => h('span', column.label)),
          ),
          ...(props.rows.length ? [] : [slots.empty?.()]),
          ...props.rows.map((row) =>
            h(
              'div',
              { 'data-slot': 'list-row' },
              props.columns.map((column) =>
                h('div', { 'data-slot': 'list-cell' }, [
                  slots.cell?.({ row, column }),
                ]),
              ),
            ),
          ),
        ])
    },
  })
  return { List }
})
vi.mock('@/components/ListViews/EmptyState.vue', async () => {
  const { defineComponent, h } = await import('vue')
  return {
    default: defineComponent({
      props: [
        'name',
        'icon',
        'title',
        'description',
        'docsLink',
        'importDoctype',
        'onCreate',
        'top',
      ],
      setup: (props) => () =>
        h('div', { 'data-slot': 'empty-state', 'data-top': props.top }, [
          h('span', { 'data-test': 'title' }, props.title),
          h('span', { 'data-test': 'description' }, props.description),
          h('span', { 'data-test': 'docs' }, props.docsLink),
          h('span', { 'data-test': 'import' }, props.importDoctype),
          h('span', { 'data-test': 'create' }, String(!!props.onCreate)),
        ]),
    }),
  }
})
vi.mock('@/components/ViewBreadcrumbs.vue', async () => {
  const { defineComponent, h } = await import('vue')
  return {
    default: defineComponent({
      props: ['label', 'modelValue', 'route', 'routeName'],
      setup: (props) => () =>
        h('nav', [props.label, ' / ', props.modelValue?.currentView?.label]),
    }),
  }
})
vi.mock('@pages/doctypes/crm_lead/list.js', () => ({
  default: {
    emptyState: {
      title: () => 'No leads yet',
      description: () => 'A lead is someone who might buy from you.',
      docsLink: 'https://docs.frappe.io/crm/lead',
    },
  },
}))
vi.mock('@/composables/useTimelinePreferences', () => ({
  timestampCell: () => ({}),
}))
vi.mock('@/stores/users', () => ({
  usersStore: () => ({
    isAdmin: () => true,
    getUser: () => ({ full_name: 'Sara Khan' }),
  }),
}))
vi.mock('@/stores/session', () => ({
  sessionStore: () => ({ user: 'sara@acme.com' }),
}))

const {
  LEAD_STATUS_COLORS,
  getCellOptions,
  getCellRecord,
  getLeadsEmptyState,
  getListColumns,
  getQuickFilterFields,
  getDealQuickFilterFields,
} = await import('@/components/FlowSetup/preview/previewList')
const { getFormFields } = await import(
  '@/components/FlowSetup/preview/previewForm'
)
const { COLUMNS, REGIONS } = await import(
  '@/components/FlowSetup/preview/previewCamera'
)
const { getPiece } = await import('@/components/FlowSetup/steps')
const PreviewLeads = (
  await import('@/components/FlowSetup/preview/PreviewLeads.vue')
).default
const GenericCell = (await import('@/components/ListViews/GenericCell.vue'))
  .default

const ROW = {
  key: 'lead-0',
  name: 'Ava Thompson',
  organization: 'Globex',
  source: 'Web form',
  status: 'Contacted',
  owner: { name: 'Maya' },
}

let app
afterEach(() => app?.unmount())

function mount(component, props) {
  const root = document.createElement('div')
  app = createApp({ render: () => h(component, props) })
  app.config.globalProperties.__ = globalThis.__
  app.mount(root)
  return root
}

describe('the preview list, as the real Leads list draws it', () => {
  it('labels the columns as the real list does, at the camera widths', () => {
    const columns = getListColumns()
    expect(columns.map((column) => column.label)).toEqual([
      'Full Name',
      'Source',
      'Assigned To',
      'Status',
      'Organization',
    ])
    expect(columns[0]).toMatchObject({
      key: 'lead_name',
      fieldname: 'lead_name',
      width: `${COLUMNS.name}px`,
    })
  })

  it('frames the columns behind the real gutter and checkbox column', () => {
    // rail 48, gutter 20, checkbox 32, gap 8, then Full Name, gap, Source
    // Full Name starts 52px into the list: its 12px padding (gutter less the
    // row's 8px inset), the 32px checkbox track and the 8px column gap
    expect(REGIONS.rows.w).toBe(48 + 52 + COLUMNS.name + 8 + COLUMNS.source)
    expect(REGIONS.owners.w).toBe(REGIONS.rows.w + 8 + COLUMNS.owner)
    // the open sidebar is the real one's 15rem
    expect(REGIONS.ready.w).toBe(240 + REGIONS.owners.w - 48)
  })

  it('keeps the rows framing while the list is empty', () => {
    // no whole-page region: an empty list keeps its column titles, with the Leads empty state under them
    expect(REGIONS.page).toBeUndefined()
    expect(getPiece('channels').preview.scene).toBe('rows')
    expect(getPiece('import').preview.scene).toBe('rows')
  })

  it('offers the quick filters the install gives CRM Lead', () => {
    expect(getQuickFilterFields().map((field) => field.fieldname)).toEqual([
      'lead_name',
      'email',
      'organization',
      'status',
      'source',
    ])
  })

  it('offers the quick filters the install gives CRM Deal', () => {
    expect(getDealQuickFilterFields().map((field) => field.fieldname)).toEqual([
      'organization',
      'status',
      'probability',
      'email',
    ])
  })

  it("takes the empty state's words from the Leads list script", () => {
    const state = getLeadsEmptyState({
      emptyState: { title: () => 'Nobody yet', docsLink: 'https://x' },
    })
    expect(state).toMatchObject({ title: 'Nobody yet', docsLink: 'https://x' })
    expect(getLeadsEmptyState(null).title).toBe('No CRM Lead yet')
  })

  it('draws each web form fieldtype as crm_form_fields.html does', () => {
    const fields = getFormFields({
      fields: [
        { label: 'Email', fieldtype: 'Data', reqd: 1 },
        { label: 'Message', fieldtype: 'Small Text' },
        { label: 'Source', fieldtype: 'Link' },
        { label: 'Subscribe', fieldtype: 'Check' },
      ],
    })
    expect(fields.map((field) => field.kind)).toEqual([
      'text',
      'long',
      'select',
      'check',
    ])
    expect(fields[0].required).toBe(true)
    expect(getFormFields({ fields: [] }).map((field) => field.label)).toEqual([
      'First Name',
      'Last Name',
      'Email',
      'Organization',
    ])
  })
})

describe('GenericCell, fed a preview row', () => {
  const cell = (key, row = ROW) =>
    mount(GenericCell, {
      column: getListColumns().find((column) => column.key === key),
      record: getCellRecord(row),
      options: getCellOptions(row),
    })

  it('draws the name as the title, with its avatar', () => {
    const root = cell('lead_name')
    expect(root.textContent).toContain('Ava Thompson')
    expect(root.querySelector('.text-ink-gray-9').textContent).toBe(
      'Ava Thompson',
    )
  })

  it("draws the status's dot in the install's colour, none while muted", () => {
    expect(LEAD_STATUS_COLORS.Contacted).toBe('orange')
    const dot = cell('status').querySelector('svg')
    expect(dot.getAttribute('class')).toContain('!text-orange-600')
    app.unmount()
    const muted = cell('status', { ...ROW, muted: true }).querySelector('svg')
    expect(muted.getAttribute('class') || '').not.toContain('!text-')
  })
})

describe('PreviewLeads', () => {
  it("keeps the column titles with no leads, and shows the Leads page's own empty state under them", () => {
    const root = mount(PreviewLeads, { rows: [] })
    const list = root.querySelector('[data-slot="list"]')
    expect(list.querySelector('[data-slot="list-header"]').textContent).toBe(
      'Full NameSourceAssigned ToStatusOrganization',
    )
    const state = root.querySelector('[data-slot="empty-state"]')
    const text = (test) =>
      state.querySelector(`[data-test="${test}"]`).textContent
    expect(text('title')).toBe('No leads yet')
    expect(text('description')).toBe(
      'A lead is someone who might buy from you.',
    )
    expect(text('docs')).toBe('https://docs.frappe.io/crm/lead')
    // Create and Import, as the real page offers them
    expect(text('import')).toBe('CRM Lead')
    expect(text('create')).toBe('true')
    expect(root.querySelector('[data-slot="list-row"]')).toBeNull()
    // no footer counts under an empty list
    expect(root.textContent).not.toContain('of 0')
    expect(root.querySelector('nav').textContent).toBe('Leads / List')
  })

  it('lays the empty state out as the real Leads page: down the whole body, at its default top', () => {
    const state = mount(PreviewLeads, { rows: [] }).querySelector(
      '[data-slot="empty-state"]',
    )
    expect(state.parentElement.className).toBe(
      'absolute inset-y-0 start-0 flex',
    )
    expect(state.parentElement.style.width).toBe('100%')
    expect(state.dataset.top).toBeUndefined()
  })

  it('centres the empty state across the window, not the part on screen', async () => {
    // the list is 1000px wide, drawn at half size from 100px; the window runs from 76px to 476px
    const frame = document.createElement('div')
    frame.className = 'setup-preview-open'
    frame.getBoundingClientRect = () => ({ left: 76, right: 476, width: 400 })
    const spies = [
      vi
        .spyOn(HTMLElement.prototype, 'offsetWidth', 'get')
        .mockReturnValue(1000),
      vi
        .spyOn(HTMLElement.prototype, 'getBoundingClientRect')
        .mockReturnValue({ left: 100, right: 600, width: 500 }),
    ]
    const root = document.createElement('div')
    frame.append(root)
    app = createApp({ render: () => h(PreviewLeads, { rows: [] }) })
    app.config.globalProperties.__ = globalThis.__
    app.mount(root)
    await nextTick()
    const span = root.querySelector('[data-slot="empty-state"]').parentElement
    expect(span.style.insetInlineStart).toBe('-48px')
    expect(span.style.width).toBe('800px')
    spies.forEach((spy) => spy.mockRestore())
  })

  it('draws the rows in the kit list, with the welcome story targets', async () => {
    const root = mount(PreviewLeads, {
      rows: [ROW, { ...ROW, key: 'lead-1', name: 'Noah Patel', owner: null }],
    })
    await nextTick()
    const list = root.querySelector('[data-slot="list"]')
    expect(list.dataset.gutter).toBe('1.25rem')
    expect(root.querySelectorAll('[data-slot="list-row"]')).toHaveLength(2)
    expect(root.textContent).toContain('2 of 2')
    expect(root.querySelector('[data-story="row-1"]').textContent).toContain(
      'Noah Patel',
    )
    expect(root.querySelector('[data-story="owner-0"]').textContent).toContain(
      'Maya',
    )
    expect(root.querySelector('[data-story="status-0"]')).not.toBeNull()
  })

  it('fades draft rows until Flow saves them', async () => {
    const draft = { ...ROW, draft: true }
    let root = mount(PreviewLeads, { rows: [draft] })
    expect(
      root.querySelector('[data-slot="list-cell"] > .opacity-60'),
    ).not.toBeNull()
    app.unmount()
    root = mount(PreviewLeads, { rows: [draft], applied: true })
    expect(
      root.querySelector('[data-slot="list-cell"] > .opacity-60'),
    ).toBeNull()
  })
})
