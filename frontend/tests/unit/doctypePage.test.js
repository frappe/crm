// The DocType page (components/DoctypePage): its address, its one draft of every part, its entry points and its states
import { createApp, effectScope, h, nextTick, reactive } from 'vue'

const access = reactive({ isAdmin: true, isPhone: false })
const pushed = []
const replaced = []
const route = reactive({ path: '/doctype/CRM%20Deal', query: {}, hash: '' })
const guards = { leave: null, update: null }

vi.mock('@/stores/users', () => ({
  usersStore: () => ({
    isAdmin: () => access.isAdmin,
    isManager: () => access.isAdmin,
  }),
}))
vi.mock('@/composables/phoneLayout', async () => {
  const { computed } = await import('vue')
  return { isPhone: computed(() => access.isPhone) }
})
vi.mock('@/router', () => ({
  default: { beforeEach: () => {}, afterEach: () => {}, onError: () => {} },
}))
vi.mock('vue-router', () => ({
  useRoute: () => route,
  useRouter: () => ({
    push: (to) => pushed.push(to),
    replace: (to) => {
      replaced.push(to)
      route.hash = to.hash
    },
  }),
  onBeforeRouteLeave: (guard) => (guards.leave = guard),
  onBeforeRouteUpdate: (guard) => (guards.update = guard),
}))

// a fake Customize editor per part: dirty on demand, a save the server may refuse
const editors = []
vi.mock('@/components/CustomizeDialog/useLayoutEditor', async () => {
  const { reactive, ref } = await import('vue')
  return {
    useLayoutEditor: (part) => {
      const editor = {
        part,
        isDirty: ref(false),
        loaded: ref({ sections: [], tabs: [], fields: [] }),
        state: reactive({
          sections: [],
          tabs: [],
          fields: {},
          newFields: [],
          isReset: false,
        }),
        unfinishedField: ref(null),
        stoppedAt: ref(null),
        selection: ref(null),
        refuse: null,
        resource: { reload: vi.fn() },
        select: { none: vi.fn(), field: vi.fn() },
        reset: vi.fn(),
        save: vi.fn(async () => {
          if (editor.refuse) throw { messages: [editor.refuse] }
          editor.isDirty.value = false
        }),
      }
      editors.push(editor)
      return editor
    },
  }
})

const page = reactive({
  data: null,
  error: null,
  setData: (data) => (page.data = data),
})
const layoutParts = reactive({
  reload: vi.fn(),
  data: {
    tables: [
      {
        fieldname: 'products',
        label: 'Products',
        doctype: 'CRM Products',
        placed_in: ['Details'],
        used_by: [],
      },
    ],
  },
})
vi.mock('@/components/CustomizeDialog/layoutStore', () => ({
  getLayoutParts: () => layoutParts,
}))
vi.mock('@/stores/meta', async () => {
  const { ref } = await import('vue')
  return {
    getMeta: () => ({
      doctypeMeta: ref({
        fields: [
          {
            fieldname: 'organization',
            label: 'Organization',
            fieldtype: 'Link',
          },
        ],
      }),
    }),
  }
})
// the finder: its picks, as the page hands them in
const finder = {}
vi.mock('@/components/DoctypePage/DoctypeFinder.vue', () => ({
  default: {
    props: ['sources'],
    setup: (p, { attrs }) => {
      Object.assign(finder, { props: p, attrs })
      return () => h('em', 'finder')
    },
  },
}))
// the server: get_doctype_page's writes, refused while `refuse` holds a message
const server = { calls: [], refuse: null, metaReloads: 0 }

// frappe-ui: what the page draws, as text and captured props
const dropdowns = []
const confirms = []
const toasts = []
const slot = (name) => ({
  name,
  setup:
    (_, { slots }) =>
    () =>
      slots.default?.({ open: false }),
})
const control = (name) => ({
  props: ['modelValue', 'options', 'disabled'],
  setup: (p) => () =>
    h(
      'u',
      { 'data-control': name, 'data-disabled': String(Boolean(p.disabled)) },
      String(p.modelValue ?? ''),
    ),
})
vi.mock('frappe-ui', () => ({
  Combobox: control('Combobox'),
  MultiSelect: control('MultiSelect'),
  Select: control('Select'),
  Switch: control('Switch'),
  TextInput: control('TextInput'),
  KeyboardShortcut: { render: () => null },
  call: vi.fn(async (method, args) => {
    server.calls.push([method.split('.').at(-1), args])
    if (server.refuse) throw { messages: [server.refuse] }
    const settings = { ...PAGE.settings, ...args.values }
    if (args.property) settings[args.property] = 'from app'
    const written =
      args.mode === 'Design' ? ['crm/fcrm/doctype/crm_deal/crm_deal.json'] : []
    return { ...PAGE, settings, changed: [], written }
  }),
  getCachedResource: () => ({ reload: () => server.metaReloads++ }),
  Badge: { props: ['label'], setup: (p) => () => h('i', `[${p.label}]`) },
  Button: {
    props: ['label', 'disabled', 'variant'],
    setup: (p) => () =>
      h('b', { 'data-disabled': String(Boolean(p.disabled)) }, p.label || ''),
  },
  Dropdown: {
    props: ['options'],
    setup:
      (p, { slots }) =>
      () => {
        dropdowns.push(p.options)
        return slots.default?.({ open: false })
      },
  },
  Skeleton: { render: () => h('s') },
  Tooltip: {
    props: ['text'],
    setup:
      (p, { slots }) =>
      () =>
        h('span', { title: p.text }, slots.default?.()),
  },
  Tabs: slot('Tabs'),
  TabButtons: {
    props: ['options', 'modelValue'],
    setup: (p) => () =>
      h('nav', { 'data-modes': p.options.map((one) => one.value).join(',') }),
  },
  Alert: { props: ['title'], setup: (p) => () => h('aside', p.title) },
  TabPanel: slot('TabPanel'),
  // the page's own answer; the pickers' and next-name lists stay empty
  createResource: (options) => {
    if (!options?.url?.includes('get_doctype_page')) return { data: null }
    page.options = options
    return page
  },
  dialog: { confirm: (options) => confirms.push(options) },
  toast: {
    success: (text) => toasts.push(['success', text]),
    error: (text) => toasts.push(['error', text]),
  },
}))
vi.mock('@/components/LayoutHeader.vue', () => ({
  default: {
    setup:
      (_, { slots }) =>
      () =>
        h('header', [slots['left-header']?.(), slots['right-header']?.()]),
  },
}))
vi.mock('@/components/ViewBreadcrumbs.vue', () => ({
  default: {
    props: ['label'],
    setup:
      (p, { slots }) =>
      () =>
        h('nav', [p.label, ' / ', slots.default?.()]),
  },
}))
const stub = (name, text = () => '') => ({
  default: {
    name,
    props: ['part', 'title'],
    setup: (p) => () => h('em', text(p)),
  },
})
vi.mock('@/components/GenericRecord/RecordTabBar.vue', () =>
  stub('RecordTabBar'),
)
vi.mock('@/components/CustomizeDialog/CustomizeEditor.vue', () =>
  stub('CustomizeEditor', (p) => `editor:${p.part.key}`),
)
vi.mock('@/components/ListViews/EmptyState.vue', () =>
  stub('EmptyState', (p) => `empty:${p.title}`),
)
vi.mock('@/components/ErrorPage.vue', () => ({
  default: { props: ['errorTitle'], setup: (p) => () => h('p', p.errorTitle) },
}))

const { parseDoctypePageHash, getLayoutHash, getSettingsHash } = await import(
  '@/components/DoctypePage/doctypePageHash'
)
const { useLayoutDraft } = await import('@/components/DoctypePage/layoutDraft')
const { getDoctypePageItem } = await import(
  '@/components/DoctypePage/doctypePageEntry'
)
const { doctypePageCommands } = await import(
  '@/components/CommandPalette/doctypePageCommands'
)
const { getGroups, getFacts, getRowHelp } = await import(
  '@/components/DoctypePage/settingsCatalogue'
)
const { getNextName } = await import('@/components/DoctypePage/nextName')
const { useSettingsDraft } = await import(
  '@/components/DoctypePage/settingsDraft'
)
const { getModeOptions, getModeQuery, getSavedMessage, parseModeQuery } =
  await import('@/components/DoctypePage/doctypeModes')
const { findItems } = await import('@/components/DoctypePage/finderItems')
const { getPartOptions } = await import('@/components/DoctypePage/partMenu')
const { getMissingColumn, getNewRow, withHidden, withRow, withoutRow } =
  await import('@/components/DoctypePage/rowLists')
const { default: DoctypePage } = await import(
  '@/components/DoctypePage/DoctypePage.vue'
)
const { default: DoctypeSettings } = await import(
  '@/components/DoctypePage/DoctypeSettings.vue'
)

const PAGE = {
  doctype: 'CRM Deal',
  label: 'Deal',
  app: 'crm',
  app_title: 'Frappe CRM',
  module: 'FCRM',
  standing: 'standard',
  kind: 'regular',
  mode: 'Customize',
  modes: [
    { mode: 'Customize', refusal: null },
    {
      mode: 'Design',
      refusal: 'Design mode on a standard DocType needs developer mode.',
    },
  ],
  can_change_settings: true,
  settings: {
    naming_rule: 'Expression',
    autoname: 'CRM-DEAL-.YYYY.-.#####',
    allow_rename: 0,
    title_field: 'organization',
    sort_field: 'modified',
    sort_order: 'DESC',
    search_fields: 'organization, email',
    max_attachments: 0,
    queue_in_background: 0,
  },
  locked: { allow_rename: "Changes only in the app's code" },
  changed: ['title_field'],
}

function makeSettingsDraft(data = PAGE) {
  page.data = data
  return effectScope().run(() => useSettingsDraft('CRM Deal', page))
}

beforeEach(() => {
  Object.assign(server, { calls: [], refuse: null, metaReloads: 0 })
  window.doctype_slugs = { doctype: 'DocType', 'crm-deal': 'CRM Deal' }
  window.page_apps = { apps: ['crm'], owners: {} }
  Object.assign(access, { isAdmin: true, isPhone: false })
  Object.assign(route, { hash: '', query: {} })
  Object.assign(page, { data: null, error: null })
  for (const list of [pushed, replaced, editors, dropdowns, confirms, toasts])
    list.length = 0
})

let app = null
afterEach(() => {
  app?.unmount()
  app = null
  document.body.innerHTML = ''
})

async function draw(component, props) {
  const root = document.createElement('div')
  document.body.appendChild(root)
  app = createApp({ render: () => h(component, props) })
  app.config.globalProperties.__ = __
  app.config.warnHandler = () => {}
  app.mount(root)
  await nextTick()
  return root
}

const drawPage = () =>
  draw(DoctypePage, { doctype: 'DocType', name: 'CRM Deal' })
const saveButton = () =>
  [...document.querySelectorAll('b')].find(
    (button) => button.textContent === 'Save',
  )
// the settings draft of the page drawn (DoctypePage draws one DoctypeModePage)
function findDraft() {
  const modePage = app._instance.subTree.component.subTree.component
  return modePage.setupState.pageDraft.settings
}
const partMenu = () =>
  dropdowns.findLast((options) => options[0]?.group === 'parts')
const menuLabels = (options) =>
  options.flatMap((group) => group.options.map((option) => option.label))

describe('the DocType page address', () => {
  it('reads the tab and the part from the hash', () => {
    expect(parseDoctypePageHash('')).toEqual({ tab: 'layout', part: null })
    expect(parseDoctypePageHash('#layout/side-panel')).toEqual({
      tab: 'layout',
      part: 'Side Panel',
    })
    expect(parseDoctypePageHash('#layout/rows/CRM Products')).toEqual({
      tab: 'layout',
      part: 'Grid Row:CRM Products',
    })
    expect(parseDoctypePageHash('#doctype-settings')).toEqual({
      tab: 'settings',
    })
    // an older address with a section still opens the tab
    expect(parseDoctypePageHash('#doctype-settings/form')).toEqual({
      tab: 'settings',
    })
    expect(parseDoctypePageHash('#details')).toEqual({
      tab: 'layout',
      part: null,
    })
  })

  it('writes the hash each part and the Settings tab read back from', () => {
    for (const key of ['Details', 'Quick Entry', 'Grid Row:CRM Products'])
      expect(parseDoctypePageHash(getLayoutHash(key)).part).toBe(key)
    expect(getSettingsHash()).toBe('#doctype-settings')
    // CRM's own Settings dialog keeps its address
    expect(parseDoctypePageHash('#settings/general').tab).toBe('layout')
  })
})

describe('the layout draft', () => {
  function makeDraft() {
    const scope = effectScope()
    return { draft: scope.run(() => useLayoutDraft()), scope }
  }
  const DETAILS = { key: 'Details', type: 'Details', title: 'Details' }
  const PANEL = { key: 'Side Panel', type: 'Side Panel', title: 'Side panel' }

  it('keeps each part’s editor, and its changes, across part switches', () => {
    const { draft } = makeDraft()
    const details = draft.getEditor(DETAILS)
    details.isDirty.value = true
    draft.getEditor(PANEL)
    expect(draft.getEditor(DETAILS)).toBe(details)
    expect(draft.isDirty.value).toBe(true)
    expect(draft.changed.value).toEqual([details])
  })

  it('saves every part with changes, then loads the others again', async () => {
    const { draft } = makeDraft()
    const details = draft.getEditor(DETAILS)
    const panel = draft.getEditor(PANEL)
    const rows = draft.getEditor({ key: 'Grid Row:X', type: 'Grid Row' })
    details.isDirty.value = true
    panel.isDirty.value = true
    const result = await draft.save()
    expect(result).toEqual({
      saved: [DETAILS, PANEL],
      failed: null,
      written: [],
    })
    expect(draft.isDirty.value).toBe(false)
    expect(rows.resource.reload).toHaveBeenCalled()
    expect(details.resource.reload).not.toHaveBeenCalled()
  })

  it('stops at the first part the server refuses', async () => {
    const { draft } = makeDraft()
    const details = draft.getEditor(DETAILS)
    const panel = draft.getEditor(PANEL)
    details.isDirty.value = true
    details.refuse = 'Label is too long'
    panel.isDirty.value = true
    const { saved, failed } = await draft.save()
    expect(saved).toEqual([])
    expect(failed.editor).toBe(details)
    expect(panel.save).not.toHaveBeenCalled()
    expect(draft.isDirty.value).toBe(true)
  })

  it('drops every change on discard', () => {
    const { draft } = makeDraft()
    const details = draft.getEditor(DETAILS)
    details.isDirty.value = true
    draft.discard()
    expect(draft.isDirty.value).toBe(false)
    expect(draft.getEditor(DETAILS)).not.toBe(details)
  })
})

describe('entry points', () => {
  it('gives a System Manager on a computer the ⋯ DocType item', () => {
    const router = { push: (to) => pushed.push(to) }
    const item = getDoctypePageItem('CRM Deal', router)
    expect(item).toMatchObject({ label: 'DocType', icon: 'lucide-file-cog' })
    item.onClick()
    expect(pushed.at(-1)).toMatchObject({ path: '/doctype/CRM%20Deal' })
  })

  it('draws no item for anyone else, nor on a phone', () => {
    access.isAdmin = false
    expect(getDoctypePageItem('CRM Deal')).toBeNull()
    Object.assign(access, { isAdmin: true, isPhone: true })
    expect(getDoctypePageItem('CRM Deal')).toBeNull()
  })

  it('offers "Edit DocType" in the palette on a doctype’s pages', () => {
    const list = { name: 'Generic List', params: { slug: 'crm-deal' } }
    expect(doctypePageCommands(list)).toEqual([
      expect.objectContaining({
        title: 'Edit DocType: CRM Deal',
        to: expect.objectContaining({ path: '/doctype/CRM%20Deal' }),
      }),
    ])
    const record = {
      name: 'Generic Record',
      params: { slug: 'doctype', name: 'CRM Deal' },
    }
    expect(doctypePageCommands(record)).toEqual([])
    access.isAdmin = false
    expect(doctypePageCommands(list)).toEqual([])
  })
})

describe('the page', () => {
  it('names the part in the last crumb, with every part and Reset in its menu', async () => {
    page.data = PAGE
    const root = await drawPage()
    expect(root.textContent).toContain('DocType / CRM Deal')
    expect(root.textContent).toContain('editor:Details')
    expect(menuLabels(partMenu())).toEqual([
      'Details',
      'Side panel',
      'Inbox panel',
      'Quick entry',
      'Required fields',
      'Products',
      'Reset Details to default',
    ])
    expect(partMenu()[1].group).toBe('Table rows')
  })

  it('opens a part from the menu and keeps the other part’s changes', async () => {
    page.data = PAGE
    const root = await drawPage()
    editors[0].isDirty.value = true
    partMenu()[0].options[1].onClick()
    await nextTick()
    expect(replaced.at(-1).hash).toBe('#layout/side-panel')
    expect(root.textContent).toContain('editor:Side Panel')
    expect(root.textContent).toContain('[Not saved]')
    partMenu()[0].options[0].onClick()
    await nextTick()
    expect(editors.filter((e) => e.part.key === 'Details')).toHaveLength(1)
    expect(confirms).toHaveLength(0)
  })

  it('saves every part with changes on one Save', async () => {
    page.data = PAGE
    route.hash = '#layout/side-panel'
    await drawPage()
    route.hash = '#layout/details'
    await nextTick()
    for (const editor of editors) editor.isDirty.value = true
    await nextTick()
    const save = [...document.querySelectorAll('b')].find(
      (button) => button.textContent === 'Save',
    )
    expect(save.dataset.disabled).toBe('false')
    save.click()
    await vi.waitFor(() =>
      expect(editors.every((editor) => editor.save.mock.calls.length)).toBe(
        true,
      ),
    )
    expect(toasts.at(-1)).toEqual(['success', 'Saved'])
  })

  it('stops Save at an unfinished field and opens its part', async () => {
    page.data = PAGE
    route.hash = '#layout/details'
    await drawPage()
    route.hash = '#layout/side-panel'
    await nextTick()
    const details = editors.find((e) => e.part.key === 'Details')
    details.isDirty.value = true
    details.unfinishedField.value = { fieldname: 'stage', fieldtype: 'Link' }
    await nextTick()
    const save = [...document.querySelectorAll('b')].find(
      (button) => button.textContent === 'Save',
    )
    save.click()
    await nextTick()
    expect(details.stoppedAt.value).toBe('stage')
    expect(details.select.field).toHaveBeenCalledWith('stage')
    expect(replaced.at(-1).hash).toBe('#layout/details')
    expect(details.save).not.toHaveBeenCalled()
  })

  it('asks before leaving with changes, and not for a tab or part', async () => {
    page.data = PAGE
    await drawPage()
    expect(guards.leave()).toBe(true)
    editors[0].isDirty.value = true
    expect(guards.update({ path: '/a' }, { path: '/a' })).toBe(true)
    const leaving = guards.leave()
    expect(confirms[0]).toMatchObject({
      title: 'Discard changes?',
      confirmLabel: 'Discard',
      cancelLabel: 'Keep editing',
    })
    confirms[0].onCancel()
    expect(await leaving).toBe(false)
    const again = guards.update({ path: '/b' }, { path: '/a' })
    confirms[1].onConfirm()
    expect(await again).toBe(true)
  })

  it('shows the standing badge, and the core line on a core doctype', async () => {
    page.data = { ...PAGE, standing: 'core' }
    const root = await drawPage()
    expect(root.textContent).toContain('[Core]')
    expect(root.textContent).toContain(
      'Layouts can change here. Fields and settings cannot.',
    )
  })

  it('shows the usual no-permission state', async () => {
    page.error = { exc_type: 'PermissionError' }
    const root = await drawPage()
    expect(root.textContent).toContain('Not permitted')
    expect(root.textContent).not.toContain('Save')
  })

  it('has no layouts for a table row', async () => {
    page.data = { ...PAGE, kind: 'child' }
    const root = await drawPage()
    expect(root.textContent).toContain('empty:No layouts')
    expect(partMenu()).toBeUndefined()
  })
})

describe('the Settings tab', () => {
  const labels = (kind) => getGroups(kind).map((group) => group.label)
  const row = (key, kind = 'regular') =>
    getGroups(kind)
      .flatMap((group) => group.rows)
      .find((one) => one.key === key)
  const drawSettings = (data = PAGE) =>
    draw(DoctypeSettings, {
      doctype: 'CRM Deal',
      page: data,
      draft: makeSettingsDraft(data),
    })
  const lane = (root, key) =>
    root.querySelector(`[data-setting="${key}"]`).lastElementChild.textContent

  it('groups the rows by what they do, and drops what a kind lacks', () => {
    expect(labels('regular')).toEqual([
      'Record IDs',
      'What a record shows',
      'Creating records',
      'History',
      'Attachments',
      'Lists and search',
      'Email and print',
    ])
    expect(labels('child')).toEqual([
      'What a record shows',
      'History',
      'As rows of a table',
    ])
    expect(labels('single')).toEqual([
      'What a record shows',
      'History',
      'Attachments',
    ])
    expect(row('queue_in_background')).toBeUndefined()
    expect(row('queue_in_background', 'submittable')).toBeTruthy()
    expect(row('editable_grid', 'child')).toBeTruthy()
  })

  it('says what a row does, and desk’s name for it in the tooltip', () => {
    expect(row('track_seen').label).toBe('Show unread records in bold')
    expect(getRowHelp(row('track_seen'))).toContain('Track Seen')
  })

  it('puts kind, module, app and fields in one line of facts', () => {
    expect(getFacts(PAGE, 64)).toBe(
      'Regular doctype · Module FCRM · Frappe CRM · 64 fields',
    )
    expect(getFacts({ ...PAGE, standing: 'custom' }, 3)).toContain(
      'Made on this site',
    )
  })

  it('works out the next record’s name from the autoname', () => {
    const year = String(new Date().getFullYear())
    const next = (autoname, extra = {}) =>
      getNextName({
        autoname,
        getFieldLabel: (name) =>
          name === 'organization' ? 'Organization' : '',
        ...extra,
      })
    expect(
      next('naming_series:', {
        series: 'CRM-DEAL-.YYYY.-',
        latest: `CRM-DEAL-${year}-00041`,
      }),
    ).toBe(`CRM-DEAL-${year}-00042`)
    expect(next('INV-.####', { latest: 'Other-7' })).toBe('INV-0001')
    expect(next('format:Q-{YYYY}-{###}')).toBe(`Q-${year}-001`)
    expect(next('autoincrement', { latest: '41' })).toBe('42')
    expect(next('field:organization')).toBe("The record's Organization")
    expect(next('prompt')).toBe('The ID the person types')
    expect(next('')).toBe('')
  })

  it('notes Reset on a changed row and why a locked row cannot change, in words', async () => {
    const root = await drawSettings()
    expect(lane(root, 'title_field')).toBe('Reset')
    expect(lane(root, 'allow_rename')).toBe('Needs developer mode')
    expect(
      root.querySelector('[data-setting="allow_rename"] [data-control]').dataset
        .disabled,
    ).toBe('true')
    expect(root.textContent).toContain(
      'Regular doctype · Module FCRM · Frappe CRM · 1 fields',
    )
    app.unmount()
    const dev = await drawSettings({
      ...PAGE,
      developer_mode: true,
      design_only: { allow_rename: 'Edit in Design' },
    })
    expect(lane(dev, 'allow_rename')).toBe('Edit in Design')
  })

  it('says once why a core doctype cannot change, with no notes', async () => {
    const reason = 'Core DocTypes cannot be customized.'
    const root = await drawSettings({
      ...PAGE,
      standing: 'core',
      can_change_settings: false,
      locked: { allow_rename: reason, title_field: reason },
    })
    expect(root.textContent).toContain(reason)
    expect(lane(root, 'title_field')).toBe('')
    expect(lane(root, 'allow_rename')).toBe('')
    expect(
      root.querySelector('[data-setting="title_field"] [data-control]').dataset
        .disabled,
    ).toBe('true')
  })

  it('draws Hide Copy as "Records can be duplicated", on when it is off', async () => {
    const root = await drawSettings({
      ...PAGE,
      settings: { ...PAGE.settings, allow_copy: 0 },
    })
    const copy = root.querySelector('[data-setting="allow_copy"]')
    expect(copy.textContent).toContain('Records can be duplicated')
    expect(copy.querySelector('[data-control]').textContent).toBe('true')
  })
})

describe('editing settings on the page', () => {
  it('draws a control for each row, disabled for a locked one', async () => {
    const root = await draw(DoctypeSettings, {
      doctype: 'CRM Deal',
      page: PAGE,
      draft: makeSettingsDraft(),
    })
    const naming = root.querySelector('[data-setting="naming"]')
    expect(
      [...naming.querySelectorAll('[data-control]')].map((one) => [
        one.dataset.control,
        one.textContent,
      ]),
    ).toEqual([
      ['Select', 'Expression'],
      ['TextInput', 'CRM-DEAL-.YYYY.-.#####'],
    ])
    const rename = root.querySelector('[data-setting="allow_rename"]')
    expect(rename.querySelector('[data-control]').dataset.disabled).toBe('true')
  })

  it('joins the one draft and Save, and sends only the changed settings', async () => {
    page.data = PAGE
    route.hash = '#doctype-settings'
    const root = await drawPage()
    const settings = findDraft()
    settings.set('title_field', 'email')
    await nextTick()
    expect(root.textContent).toContain('[Not saved]')
    saveButton().click()
    await vi.waitFor(() => expect(toasts.at(-1)).toEqual(['success', 'Saved']))
    expect(server.calls).toEqual([
      [
        'save_doctype_settings',
        {
          doctype: 'CRM Deal',
          values: { title_field: 'email' },
          mode: 'Customize',
        },
      ],
    ])
    expect(server.metaReloads).toBe(1)
  })

  it('shows a refusal under its row, and opens the Settings tab', async () => {
    page.data = PAGE
    route.hash = '#layout/details'
    const root = await drawPage()
    findDraft().set('autoname', 'field:nope')
    server.refuse = 'Invalid fieldname <b>nope</b> in autoname'
    saveButton().click()
    await vi.waitFor(() =>
      expect(toasts.at(-1)).toEqual(['error', 'Not saved']),
    )
    expect(replaced.at(-1).hash).toBe('#doctype-settings')
    await nextTick()
    const alert = root.querySelector('[role="alert"]')
    expect(alert.textContent.trim()).toBe('Invalid fieldname nope in autoname')
    expect(alert.previousElementSibling.dataset.setting).toBe('naming')
    expect(root.textContent).toContain('[Not saved]')
  })

  it('resets a setting this site changed from its Reset button', async () => {
    const root = await draw(DoctypeSettings, {
      doctype: 'CRM Deal',
      page: PAGE,
      draft: makeSettingsDraft(),
    })
    const reset = [
      ...root.querySelectorAll('[data-setting="title_field"] b'),
    ].find((button) => button.textContent === 'Reset')
    reset.click()
    await vi.waitFor(() => expect(server.calls).toHaveLength(1))
    expect(server.calls[0]).toEqual([
      'reset_doctype_setting',
      { doctype: 'CRM Deal', property: 'title_field' },
    ])
  })

  it('opens a found setting in the Settings tab, and a found field in its part', async () => {
    page.data = PAGE
    await drawPage()
    finder.attrs.onPickSetting({ key: 'search_fields' })
    await nextTick()
    expect(replaced.at(-1).hash).toBe('#doctype-settings')
    finder.attrs.onPickField({
      fieldname: 'qty',
      partKey: 'Grid Row:CRM Products',
    })
    await nextTick()
    expect(replaced.at(-1).hash).toBe('#layout/rows/CRM Products')
    const rows = editors.find((e) => e.part.key === 'Grid Row:CRM Products')
    expect(rows.select.field).toHaveBeenCalledWith('qty')
    expect(finder.props.sources.doctypes).toHaveLength(2)
  })
})

const BOTH = {
  ...PAGE,
  modes: [
    { mode: 'Customize', refusal: null },
    { mode: 'Design', refusal: null },
  ],
}

describe('the two modes', () => {
  it('keeps the mode in the URL query only when it is not the page’s own', () => {
    expect(parseModeQuery({ mode: 'design' })).toBe('Design')
    expect(parseModeQuery({ mode: 'DESIGN' })).toBe('Design')
    expect(parseModeQuery({ mode: 'nope' })).toBe(null)
    expect(parseModeQuery({})).toBe(null)
    expect(getModeQuery(BOTH, { a: '1' }, 'Design')).toEqual({
      a: '1',
      mode: 'design',
    })
    expect(getModeQuery(BOTH, { a: '1', mode: 'design' }, 'Customize')).toEqual(
      { a: '1' },
    )
  })

  it('offers the switch only when both modes apply', () => {
    expect(getModeOptions(PAGE)).toBe(null)
    expect(getModeOptions(BOTH).map((one) => one.value)).toEqual([
      'Design',
      'Customize',
    ])
  })

  it('names the first file a Design save wrote, and how many more', () => {
    expect(getSavedMessage()).toBe('Saved')
    expect(getSavedMessage(['a/layouts.json'])).toBe(
      'Saved. a/layouts.json written',
    )
    expect(getSavedMessage(['a.json', 'b.json', 'c.json'])).toBe(
      'Saved. a.json and 2 more written',
    )
  })

  it('switches modes freely with no changes, and asks Cancel, Discard or Save first with changes', async () => {
    page.data = BOTH
    await drawPage()
    const toDesign = [
      { path: '/a', query: { mode: 'design' } },
      { path: '/a', query: {} },
    ]
    expect(guards.update(...toDesign)).toBe(true)
    editors[0].isDirty.value = true
    // a tab or part in the same mode does not ask
    expect(guards.update({ path: '/a', query: {} }, toDesign[1])).toBe(true)

    const cancelled = guards.update(...toDesign)
    const labels = confirms[0].actions.map((action) => action.label)
    expect(labels).toEqual(['Cancel', 'Discard', 'Save first'])
    confirms[0].actions[0].onClick()
    expect(await cancelled).toBe(false)

    const closed = guards.update(...toDesign)
    confirms[1].onCancel()
    expect(await closed).toBe(false)

    const saved = guards.update(...toDesign)
    await confirms[2].actions[2].onClick()
    expect(await saved).toBe(true)
    expect(editors[0].save).toHaveBeenCalled()

    editors.at(-1).isDirty.value = true
    const before = editors.length
    const discarded = guards.update(...toDesign)
    confirms[3].actions[1].onClick()
    expect(await discarded).toBe(true)
    // the changes are dropped: the open part gets a fresh editor
    expect(editors.length).toBe(before + 1)
    expect(editors.at(-1).isDirty.value).toBe(false)
  })

  it('opens Design from the URL, with its own editors and settings save', async () => {
    route.query = { mode: 'design' }
    page.data = { ...BOTH, mode: 'Design' }
    route.hash = '#doctype-settings'
    const root = await drawPage()
    expect(page.options.params).toMatchObject({ mode: 'Design' })
    expect(editors.every((editor) => editor.part.mode === 'Design')).toBe(true)
    findDraft().set('title_field', 'email')
    await nextTick()
    expect(root.textContent).toContain('[Not saved]')
    saveButton().click()
    await vi.waitFor(() =>
      expect(toasts.at(-1)).toEqual([
        'success',
        'Saved. crm/fcrm/doctype/crm_deal/crm_deal.json written',
      ]),
    )
    expect(server.calls.at(-1)[1]).toMatchObject({ mode: 'Design' })
  })

  it('gives Customize its own editors, with no mode', async () => {
    page.data = BOTH
    await drawPage()
    expect(page.options.params.mode).toBeUndefined()
    expect(editors.every((editor) => !editor.part.mode)).toBe(true)
  })
})

describe('Design rows', () => {
  const keys = (groups) =>
    groups.flatMap((group) => [group.key, ...group.rows.map((one) => one.key)])

  it('adds the Design rows, the desk group and the row lists only in Design', () => {
    const customize = keys(getGroups('regular'))
    const design = keys(getGroups('regular', { design: true, keys: [] }))
    for (const key of ['desk', 'default_view', 'links', 'actions', 'states'])
      expect(customize).not.toContain(key)
    expect(design).toEqual(
      expect.arrayContaining([
        'desk',
        'default_view',
        'links',
        'actions',
        'states',
      ]),
    )
  })

  it('leaves out a Design row the page’s settings do not hold', () => {
    const table = keys(
      getGroups('child', {
        design: true,
        keys: ['grid_page_length', 'allow_bulk_edit'],
      }),
    )
    expect(keys(getGroups('child'))).not.toContain('grid_page_length')
    expect(table).toEqual(
      expect.arrayContaining(['grid_page_length', 'allow_bulk_edit']),
    )
    expect(table).not.toContain('rows_threshold_for_grid_search')
  })

  it('leaves the list-only rows and lists out of a Single', () => {
    const single = keys(getGroups('single', { design: true }))
    expect(single).toContain('actions')
    expect(single).not.toContain('links')
    expect(single).not.toContain('states')
    expect(single).not.toContain('default_view')
  })

  it('edits a list as whole rows: add, change, hide, remove', () => {
    const row = getNewRow('actions')
    expect(row).toEqual({
      label: '',
      action_type: 'Server Action',
      action: '',
      group: '',
      hidden: 0,
    })
    expect(getMissingColumn('actions', row).key).toBe('label')
    const filled = { ...row, label: 'Sync', action: 'crm.api.sync' }
    expect(getMissingColumn('actions', filled)).toBe(null)
    const rows = withRow([], filled)
    expect(withRow(rows, { ...filled, label: 'Pull' }, 0)[0].label).toBe('Pull')
    expect(withHidden(rows, 0, true)[0].hidden).toBe(1)
    expect(withoutRow(rows, 0)).toEqual([])
    expect(rows).toHaveLength(1)
  })
})

describe('the finder in Design', () => {
  const doctypes = [
    {
      meta: {
        fields: [
          { fieldname: 'status', label: 'Status', fieldtype: 'Select' },
          {
            fieldname: 'custom_status_note',
            label: 'Status note',
            fieldtype: 'Data',
            is_custom_field: 1,
          },
        ],
      },
    },
  ]

  it('leaves out this site’s custom fields and finds the Design rows', () => {
    const customize = findItems('status', { doctypes, kind: 'regular' })
    expect(customize.fields.map((one) => one.fieldname)).toEqual([
      'status',
      'custom_status_note',
    ])
    expect(customize.settings.map((one) => one.key)).not.toContain('states')

    const design = findItems('status', {
      doctypes,
      kind: 'regular',
      design: true,
      keys: [],
    })
    expect(design.fields.map((one) => one.fieldname)).toEqual(['status'])
    expect(design.settings).toContainEqual(
      expect.objectContaining({ key: 'states', suffix: 'Rows' }),
    )
  })

  it('finds a row list by desk’s name, and a desk-only row', () => {
    const found = (query) =>
      findItems(query, {
        doctypes: [],
        kind: 'regular',
        design: true,
        keys: [],
      }).settings.map((one) => one.key)
    expect(found('links')).toContain('links')
    expect(found('default view')).toContain('default_view')
  })
})

describe('the part menu in Design', () => {
  const groups = [
    { group: 'Record', parts: [{ key: 'details', type: 'Details' }] },
    {
      group: 'Table rows',
      parts: [{ key: 'rows', type: 'Grid Row', doctype: 'CRM Products' }],
    },
  ]
  const lanes = (options) =>
    options.flatMap((group) =>
      group.options.map((option) => option.slots?.suffix().children),
    )
  const menu = (extra) =>
    getPartOptions({
      groups,
      currentKey: 'details',
      partTitle: 'Details',
      standing: 'standard',
      layoutParts: {
        shipped: { Details: 'Frappe CRM' },
        tables: [{ doctype: 'CRM Products', shipped: null }],
        changed: ['Details'],
      },
      openPart: () => {},
      resetPart: () => {},
      ...extra,
    })

  it('says which app ships each part, and has no Reset', () => {
    const design = menu({ isDesign: true })
    expect(lanes(design)).toEqual(['Frappe CRM', 'Not shipped'])
    expect(design.map((group) => group.group)).not.toContain('reset')
  })

  it('keeps Changed / Default and Reset in Customize', () => {
    const customize = menu()
    expect(lanes(customize).slice(0, 2)).toEqual(['Changed', 'Default'])
    expect(customize.map((group) => group.group)).toContain('reset')
  })
})
