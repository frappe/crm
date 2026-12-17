import GenericCell from '@/components/ListViews/GenericCell.vue'
import { createApp, h } from 'vue'

const drawn = vi.hoisted(() => [])

vi.mock('@framework/ui/components/Fields', async (importOriginal) => {
  const { defineComponent, h } = await import('vue')
  return {
    ...(await importOriginal()),
    FieldActionButtons: defineComponent({
      props: ['field', 'value', 'record'],
      setup(props) {
        drawn.push(props)
        return () => h('button', { 'data-slot': 'field-action' })
      },
    }),
  }
})
vi.mock('@/composables/useTimelinePreferences', () => ({
  timestampCell: () => ({}),
}))
vi.mock('@/stores/users', () => ({
  usersStore: () => ({
    getUser: (id) => ({ full_name: id.split('@')[0] }),
    getUserLabel: (id) => id.split('@')[0],
  }),
}))
vi.mock('@/stores/availability', () => ({
  availabilityStore: () => ({ crmUserStatus: () => null, dotColor: () => '' }),
}))
vi.mock('@/stores/session', () => ({
  sessionStore: () => ({ user: 'ann@x.com' }),
}))

const fields = [
  { fieldname: 'email_id', fieldtype: 'Data', options: 'Email' },
  { fieldname: 'mobile_no', fieldtype: 'Phone' },
]
const options = { meta: { name: 'Supplier', fields } }

// the cell in a row that opens on click, as the list's rows do
function render(column, record) {
  const root = document.createElement('div')
  const opened = []
  const filtered = []
  const app = createApp({
    render: () =>
      h('div', { onClick: () => opened.push(record.name) }, [
        h(GenericCell, {
          column,
          record,
          options,
          onFilter: () => filtered.push(record.name),
        }),
      ]),
  })
  app.mount(root)
  return { root, opened, filtered, unmount: () => app.unmount() }
}

describe('GenericCell Email and Phone values', () => {
  beforeEach(() => drawn.splice(0))

  it('draws the field actions before the value, with the row’s record', () => {
    const record = { name: 'SUP-1', email_id: 'ada@x.com' }
    const { root, unmount } = render({ key: 'email_id', type: 'Data' }, record)
    expect(root.querySelector('a')).toBeNull()
    expect(root.textContent.trim()).toBe('ada@x.com')
    expect(drawn).toHaveLength(1)
    expect(drawn[0].field).toEqual(fields[0])
    expect(drawn[0].value).toBe('ada@x.com')
    expect(drawn[0].record).toEqual({
      doctype: 'Supplier',
      name: 'SUP-1',
      surface: 'list',
    })
    unmount()
  })

  it('opens the row on a click on the value, without filtering', () => {
    const record = { name: 'SUP-2', mobile_no: '+91 98765 43210' }
    const { root, opened, filtered, unmount } = render(
      { key: 'mobile_no', type: 'Phone' },
      record,
    )
    expect(drawn[0].field).toEqual(fields[1])
    root.querySelector('span.truncate').click()
    expect(opened).toEqual(['SUP-2'])
    expect(filtered).toEqual([])
    unmount()
  })
})

describe('GenericCell status and website', () => {
  it('draws a coloured Link status as a dot and its label', () => {
    const column = { key: 'status', type: 'Link', options: 'Lead Status' }
    const record = { name: 'L-1', status: 'Open' }
    const root = document.createElement('div')
    const app = createApp({
      render: () =>
        h(GenericCell, {
          column,
          record,
          options: { statusColors: { Open: 'red' } },
        }),
    })
    app.mount(root)
    expect(root.textContent.trim()).toBe('Open')
    expect(root.querySelector('svg').getAttribute('class')).toContain(
      'text-red-600',
    )
    app.unmount()
  })

  it('opens a website from its host, not the row', () => {
    const open = vi.spyOn(window, 'open').mockImplementation(() => null)
    const { root, opened, unmount } = render(
      { key: 'site', type: 'Data', options: 'URL' },
      { name: 'O-1', site: 'https://www.acme.com' },
    )
    const label = root.querySelector('button')
    expect(label.textContent.trim()).toBe('acme.com')
    expect(label.firstElementChild.classList).toContain('lucide-globe')
    label.click()
    expect(opened).toEqual([])
    expect(open).toHaveBeenCalled()
    open.mockRestore()
    unmount()
  })
})

describe('GenericCell assignees', () => {
  function renderAssign(users) {
    const filters = []
    const root = document.createElement('div')
    const app = createApp({
      render: () =>
        h(GenericCell, {
          column: { key: '_assign', type: 'Text' },
          record: { name: 'L-1', _assign: JSON.stringify(users) },
          onFilter: ({ value }) => filters.push(value),
        }),
    })
    app.mount(root)
    return { root, filters, unmount: () => app.unmount() }
  }

  it('filters by the person clicked', () => {
    const { root, filters, unmount } = renderAssign(['ann@x.com', 'bo@x.com'])
    root.querySelector('[data-user="bo@x.com"]').click()
    expect(filters).toEqual([['like', '%bo@x.com%']])
    unmount()
  })

  it('filters by the only assignee from their name', () => {
    const { root, filters, unmount } = renderAssign(['ann@x.com'])
    root.querySelector('span.truncate').click()
    expect(filters).toEqual([['like', '%ann@x.com%']])
    unmount()
  })
})
