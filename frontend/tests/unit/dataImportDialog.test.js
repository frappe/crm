vi.mock('@/stores/session', () => ({
  sessionStore: () => ({ isLoggedIn: true, user: 'sales@example.com' }),
}))
vi.mock('@/stores/users', () => ({
  usersStore: () => ({
    users: { fetched: true, promise: Promise.resolve() },
    isCrmUser: () => true,
    getUser: () => ({ full_name: 'Sales User', name: 'sales@example.com' }),
  }),
}))
vi.mock('@/stores/views', () => ({
  viewsStore: () => ({
    views: { promise: Promise.resolve(), data: [] },
    standardViews: { value: {} },
    getDefaultView: () => null,
    getDoctypeDefaultView: () => null,
  }),
}))
const page = { default: { render: () => null } }
vi.mock('@/pages/GenericRecord.vue', () => page)
vi.mock('@/pages/GenericList.vue', () => page)
vi.mock('@/pages/DataImport.vue', () => page)

// the kit's wizard; `props` says whether it has the frameless mode (frappe#49415)
const wizard = vi.hoisted(() => ({ props: { frameless: Boolean } }))
vi.mock('@framework/ui/components/DataImport', () => ({
  DataImportWizard: wizard,
}))

const frappeUI = vi.hoisted(() => ({
  toast: {
    loading: vi.fn(() => 'toast-1'),
    success: vi.fn(),
    warning: vi.fn(),
    error: vi.fn(),
    dismiss: vi.fn(),
  },
  call: vi.fn(),
}))
vi.mock('frappe-ui', async (importOriginal) => ({
  ...(await importOriginal()),
  ...frappeUI,
}))

const { default: router } = await import('@/router')
const dialog = await import('@/composables/dataImportDialog')
const { getDataImportHash, isLayerHash, parseDataImportHash } = await import(
  '@/utils/layerHash'
)
const { getListDoctype } = await import('@/utils/doctypeRoutes')
const { recordDialogWrite } = await import('@/utils/recordDialog')
const { parseActivityHash } = await import('@/utils/activityHash')

const {
  dataImportOpen,
  dataImportRuns,
  endDataImportRun,
  onDataImportAddress,
  openDataImport,
  showDataImport,
  shownRun,
} = dialog

let list = ''
const path = () => router.currentRoute.value.fullPath.replace(list, 'LIST')
const goBack = () =>
  new Promise((resolve) => {
    const stop = router.afterEach(() => (stop(), resolve()))
    router.back()
  })

beforeEach(async () => {
  window.doctype_slugs = { 'site-visit': 'Site Visit' }
  wizard.props = { frameless: Boolean }
  vi.clearAllMocks()
  dataImportRuns.splice(0)
  shownRun.value = null
  list = `/leads/view/list?test=${Math.random().toString(36).slice(2)}`
  await router.push(list)
})

describe('import dialog address', () => {
  it('reads and writes "#data-import[/<import>]"', () => {
    expect(parseDataImportHash('#data-import')).toEqual({ name: null })
    expect(parseDataImportHash('#data-import/CRM Lead Import-00015')).toEqual({
      name: 'CRM Lead Import-00015',
    })
    expect(parseDataImportHash('#data-import/')).toBeNull()
    expect(parseDataImportHash('#data-imports')).toBeNull()
    expect(parseDataImportHash('#breakdown')).toBeNull()
    expect(getDataImportHash()).toBe('#data-import')
    expect(getDataImportHash('CRM Lead Import-00015')).toBe(
      '#data-import/CRM Lead Import-00015',
    )
  })

  it('is a layer hash, never a tab', () => {
    expect(isLayerHash('#data-import')).toBe(true)
    expect(isLayerHash('#data-import/DI-1')).toBe(true)
    expect(parseActivityHash('#data-import/DI-1')).toEqual({
      tab: '',
      anchor: '',
    })
  })

  it('opens over the list from Import, and Back closes it', async () => {
    await openDataImport('CRM Lead')
    expect(path()).toBe('LIST#data-import')
    expect(dataImportOpen.value).toBe(true)

    await goBack()
    expect(path()).toBe('LIST')
    expect(dataImportOpen.value).toBe(false)
  })

  it('takes the name of the first save in place, so Back still closes it in one press', async () => {
    await openDataImport('CRM Lead')
    await showDataImport('CRM Lead Import-00015')
    expect(path()).toBe('LIST#data-import/CRM%20Lead%20Import-00015')
    expect(dialog.dataImportOpen.value).toBe(true)

    await goBack()
    expect(path()).toBe('LIST')
  })

  it('closes back onto its opener after the address took a name', async () => {
    await openDataImport('CRM Lead')
    await showDataImport('DI-1')
    dataImportOpen.value = false
    await dialog.closeDataImport()
    expect(path()).toBe('LIST')
    expect(history.state.forward).toContain('#data-import')
  })

  it('opens from a link, through the redirect of a generic route', async () => {
    await router.push('/site-visit#data-import/Site Visit Import-1')
    expect(path()).toBe(
      '/site-visit/view/list#data-import/Site%20Visit%20Import-1',
    )
    expect(parseDataImportHash(router.currentRoute.value.hash)).toEqual({
      name: 'Site Visit Import-1',
    })
  })

  it('opens the import page on a Frappe without the frameless wizard', async () => {
    wizard.props = {}
    await openDataImport('CRM Lead')
    expect(path()).toBe('/data-import/doctype/CRM%20Lead')
  })

  it('reopens the running import of the doctype, not a new one', async () => {
    dataImportRuns.push({
      id: 1,
      name: 'DI-7',
      doctype: 'CRM Lead',
      running: true,
    })
    await openDataImport('CRM Deal')
    expect(path()).toBe('LIST#data-import')
    await openDataImport('CRM Lead')
    expect(path()).toBe('LIST#data-import/DI-7')
  })
})

describe('list doctype under the dialog', () => {
  it('names built-in and generic lists, and nothing else', () => {
    expect(getListDoctype(router.resolve('/leads'))).toBe('CRM Lead')
    expect(getListDoctype(router.resolve('/data-import'))).toBe('Data Import')
    expect(getListDoctype(router.resolve('/site-visit/view/list'))).toBe(
      'Site Visit',
    )
    expect(getListDoctype(router.resolve('/leads/LEAD-1'))).toBeNull()
  })
})

describe('imports the dialog keeps', () => {
  const open = (name, previous) =>
    onDataImportAddress({ name }, previous, 'CRM Lead')

  it('starts a new import of the list under it', () => {
    open(null)
    expect(dataImportRuns).toHaveLength(1)
    expect(shownRun.value).toMatchObject({ name: null, doctype: 'CRM Lead' })
  })

  it('keeps the import on screen when its first save names it', () => {
    open(null)
    const run = shownRun.value
    run.name = 'DI-1'
    open('DI-1', { name: null })
    expect(shownRun.value).toBe(run)
    expect(dataImportRuns).toHaveLength(1)
  })

  it('drops an import closed before it ran, so the next Import starts fresh', () => {
    open(null)
    const first = shownRun.value
    onDataImportAddress(null, { name: null }, 'CRM Lead')
    open(null)
    expect(shownRun.value).not.toBe(first)
    expect(dataImportRuns).toEqual([shownRun.value])
  })

  it('keeps a running import after a close, with a toast that View opens on its page', async () => {
    open('DI-1')
    const run = shownRun.value
    run.running = true
    onDataImportAddress(null, { name: 'DI-1' }, 'CRM Lead')
    expect(frappeUI.toast.loading).toHaveBeenCalledWith(
      'Importing leads…',
      expect.objectContaining({ duration: Infinity }),
    )
    expect(run.toast).toBe('toast-1')

    open(null)
    expect(dataImportRuns).toContain(run)
    expect(shownRun.value).not.toBe(run)

    await frappeUI.toast.loading.mock.calls[0][1].action.onClick()
    expect(router.currentRoute.value.fullPath).toBe('/data-import/DI-1')
  })

  it('turns the toast into the result and reloads the list once the run ends', async () => {
    open('DI-1')
    const run = shownRun.value
    run.running = true
    onDataImportAddress(null, { name: 'DI-1' }, 'CRM Lead')
    open(null)
    run.running = false
    frappeUI.call.mockResolvedValue({
      status: 'Partial Success',
      success: 231,
      failed: 17,
    })

    await endDataImportRun(run, {
      name: 'DI-1',
      reference_doctype: 'CRM Lead',
      status: 'Partial Success',
    })
    expect(recordDialogWrite.value).toEqual({ doctype: 'CRM Lead' })
    expect(frappeUI.toast.warning).toHaveBeenCalledWith(
      '231 leads imported, 17 failed',
      expect.objectContaining({ id: 'toast-1' }),
    )
    expect(dataImportRuns).not.toContain(run)
  })

  it('shows no toast for a run that ends in the open dialog', async () => {
    await openDataImport('CRM Lead')
    open('DI-1')
    await endDataImportRun(shownRun.value, {
      name: 'DI-1',
      reference_doctype: 'CRM Lead',
      status: 'Success',
    })
    expect(recordDialogWrite.value).toEqual({ doctype: 'CRM Lead' })
    expect(frappeUI.toast.success).not.toHaveBeenCalled()
    expect(frappeUI.call).not.toHaveBeenCalled()
  })

  it('reopens a running import by its address afresh, and drops its toast', () => {
    open('DI-1')
    const run = shownRun.value
    run.running = true
    onDataImportAddress(null, { name: 'DI-1' }, 'CRM Lead')
    open('DI-1')
    expect(frappeUI.toast.dismiss).toHaveBeenCalledWith('toast-1')
    expect(shownRun.value).not.toBe(run)
    expect(shownRun.value).toMatchObject({ name: 'DI-1', running: false })
    expect(dataImportRuns).toEqual([shownRun.value])
  })
})

describe('result toast', () => {
  const { getImportEndToast, getImportTitle } = dialog

  it('names the list in the dialog title', () => {
    expect(getImportTitle('CRM Lead')).toBe('Import leads')
    expect(getImportTitle('Site Visit')).toBe('Import Site Visit records')
    expect(getImportTitle('')).toBe('Import data')
  })

  it('says how the run ended', () => {
    expect(
      getImportEndToast('CRM Lead', { status: 'Success', success: 248 }),
    ).toEqual({ type: 'success', message: '248 leads imported' })
    expect(getImportEndToast('CRM Deal', { status: 'Error' })).toEqual({
      type: 'error',
      message: 'Import of deals failed',
    })
    expect(getImportEndToast('CRM Deal', { status: 'Timed Out' }).message).toBe(
      'Import of deals timed out',
    )
    expect(getImportEndToast('CRM Deal', { status: 'Pending' }).message).toBe(
      'Import of deals did not start',
    )
  })
})
