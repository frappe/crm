import router from '@/router'
import { getDoctypeViews, isDialogRecord } from '@/pageFiles/views'
import { getFullPageRoute } from '@/utils/doctypeRoutes'
import { getRecordBodyProps } from '@/utils/recordBody'
import {
  afterRecordDialogNavigation,
  announceRecordDialogWrite,
  closeRecordDialog,
  getRecordDialogHash,
  getRecordDialogRedirect,
  onRecordDialogWrite,
  openFullPage,
  openStandardRecordDialog,
  parseRecordDialogHash,
  recordDialog,
} from '@/utils/recordDialog'
import { parseActivityHash } from '@/utils/activityHash'
import { withLayerHash } from '@/utils/layerHash'
import { effectScope, nextTick } from 'vue'
import { START_LOCATION } from 'vue-router'

const resolve = (path) => router.resolve(path)
const fakeRouter = () => ({
  push: vi.fn(),
  back: vi.fn(),
  replace: vi.fn(),
  resolve: (location) => router.resolve(location),
})

beforeEach(() => {
  recordDialog.value = null
  window.history.replaceState({}, '')
})

describe('views.json', () => {
  it('opens tasks, call logs and notes in a dialog', () => {
    for (const doctype of ['CRM Task', 'CRM Call Log', 'FCRM Note']) {
      expect(isDialogRecord(doctype)).toBe(true)
    }
    expect(getDoctypeViews('CRM Task')).toEqual({ record: 'dialog' })
    expect(isDialogRecord('CRM Lead')).toBe(false)
    expect(getDoctypeViews('constructor')).toEqual({})
  })
})

describe('record dialog routes', () => {
  it('gives each record an address under its list, and a full page under that', () => {
    expect(resolve('/tasks/7').name).toBe('Task')
    expect(resolve('/notes/n1').params).toEqual({ noteId: 'n1' })
    expect(resolve('/call-logs/c1').name).toBe('Call Log')
    expect(resolve('/tasks/7/page')).toMatchObject({
      name: 'Task Page',
      params: { taskId: '7' },
    })
    expect(router.resolve(getFullPageRoute('FCRM Note', 'n1')).href).toBe(
      '/crm/notes/n1/page',
    )
    expect(getFullPageRoute('CRM Lead', 'L-1')).toBeNull()
  })

  it('shows the list first on a direct load, then the record', () => {
    const local = fakeRouter()
    const redirect = getRecordDialogRedirect(
      resolve('/tasks/7'),
      START_LOCATION,
    )
    expect(redirect).toMatchObject({ name: 'Tasks', replace: true })
    afterRecordDialogNavigation(
      local,
      resolve('/tasks/view/list'),
      START_LOCATION,
    )
    expect(local.push).toHaveBeenCalledWith('/tasks/7')
    expect(recordDialog.value).toBeNull()
    // the record's own navigation then says the page was loaded there
    const list = resolve('/tasks/view/list')
    afterRecordDialogNavigation(local, resolve('/tasks/7'), list)
    expect(recordDialog.value).toMatchObject({ name: '7', pageLoad: true })
    afterRecordDialogNavigation(local, resolve('/tasks/8'), list)
    expect(recordDialog.value).toMatchObject({ name: '8', pageLoad: false })
  })

  it('keeps the address over its own list, and leaves a full page alone', () => {
    const list = resolve('/tasks/view/list')
    expect(getRecordDialogRedirect(resolve('/tasks/7'), list)).toBeNull()
    expect(
      getRecordDialogRedirect(resolve('/tasks/7/page'), START_LOCATION),
    ).toBeNull()
  })

  it("opens over any other page in that page's hash", () => {
    const deal = resolve('/deals/D-1?x=1#tasks')
    expect(getRecordDialogRedirect(resolve('/tasks/7'), deal)).toEqual({
      path: '/deals/D-1',
      query: { x: '1' },
      hash: '#tasks/7',
    })
    // a note over the Tasks list is a hash on that list
    const local = fakeRouter()
    afterRecordDialogNavigation(
      local,
      resolve('/tasks/7'),
      resolve('/tasks/view/list'),
    )
    expect(
      getRecordDialogRedirect(resolve('/notes/n%201'), resolve('/tasks/7')),
    ).toMatchObject({ path: '/tasks/view/list', hash: '#notes/n%201' })
  })

  it('sends an old ?open= link to the record address', () => {
    expect(
      getRecordDialogRedirect(
        resolve('/tasks/view/list?open=7'),
        START_LOCATION,
      ),
    ).toMatchObject({ name: 'Task', params: { taskId: '7' }, replace: true })
    expect(
      getRecordDialogRedirect(
        resolve('/leads/view/list?open=7'),
        START_LOCATION,
      ),
    ).toBeNull()
  })

  it('opens over its list, and drops a dialog hash the list had', () => {
    const local = fakeRouter()
    const list = resolve('/tasks/view/list#notes/n1')
    afterRecordDialogNavigation(local, resolve('/tasks/7'), list)
    expect(recordDialog.value).toMatchObject({
      doctype: 'CRM Task',
      name: '7',
      path: '/tasks/7',
    })
    expect(recordDialog.value.under.fullPath).toBe('/tasks/view/list')
    afterRecordDialogNavigation(local, resolve('/tasks/8'), resolve('/tasks/7'))
    expect(recordDialog.value.under.fullPath).toBe('/tasks/view/list')
    afterRecordDialogNavigation(local, list, resolve('/tasks/8'))
    expect(recordDialog.value).toMatchObject({
      doctype: 'FCRM Note',
      name: 'n1',
    })
  })

  it('opens from a hash on any page, as on a reload, with the page under it as is', () => {
    const local = fakeRouter()
    const deal = resolve('/deals/D-1#call-logs/c%2F1')
    afterRecordDialogNavigation(local, deal, START_LOCATION)
    expect(recordDialog.value).toEqual({
      doctype: 'CRM Call Log',
      name: 'c/1',
      standard: false,
      path: '/deals/D-1#call-logs/c%2F1',
      under: null,
      pageLoad: true,
    })
    afterRecordDialogNavigation(local, resolve('/deals/D-1#tasks'), deal)
    expect(recordDialog.value).toBeNull()
  })

  it('closes a hash dialog by Back to the same page, else by dropping the hash', () => {
    const local = fakeRouter()
    local.currentRoute = { value: resolve('/deals/D-1#tasks/7') }
    afterRecordDialogNavigation(local, local.currentRoute.value, START_LOCATION)
    const request = recordDialog.value
    window.history.replaceState({ back: '/deals/D-1#tasks' }, '')
    closeRecordDialog(local, request)
    expect(local.back).toHaveBeenCalled()

    window.history.replaceState({ back: '/deals/D-1#notes/n1' }, '')
    closeRecordDialog(local, request)
    expect(local.replace).toHaveBeenCalledWith({
      path: '/deals/D-1',
      query: {},
      hash: '',
    })
  })

  it('closes by Back when the page under it is the entry before, else by replace', () => {
    const local = fakeRouter()
    afterRecordDialogNavigation(
      local,
      resolve('/tasks/7'),
      resolve('/tasks/view/list'),
    )
    const request = recordDialog.value
    window.history.replaceState({ back: '/tasks/view/list' }, '')
    closeRecordDialog(local, request)
    expect(local.back).toHaveBeenCalled()

    window.history.replaceState({ back: null }, '')
    closeRecordDialog(local, request)
    expect(local.replace).toHaveBeenCalledWith('/tasks/view/list')

    // a dialog that is no longer the open one leaves the route alone
    closeRecordDialog(local, { ...request })
    expect(local.replace).toHaveBeenCalledTimes(1)
  })

  it('opens the full page here, or in a new tab with Cmd or Ctrl', () => {
    const local = fakeRouter()
    const open = vi.spyOn(window, 'open').mockImplementation(() => null)
    expect(openFullPage(local, 'CRM Task', '7')).toBe(true)
    expect(local.push).toHaveBeenCalledWith({
      name: 'Task Page',
      params: { taskId: '7' },
    })
    const select = { detail: { originalEvent: { metaKey: true } } }
    expect(openFullPage(local, 'CRM Task', '7', select)).toBe(false)
    expect(open).toHaveBeenCalledWith('/crm/tasks/7/page', '_blank')
    open.mockRestore()
  })
})

describe('record dialog hash', () => {
  it('reads and writes "#<address word>/<name>"', () => {
    expect(parseRecordDialogHash('#tasks/7')).toEqual({
      doctype: 'CRM Task',
      name: '7',
      standard: false,
    })
    expect(getRecordDialogHash('CRM Call Log', 'a/b c')).toBe(
      '#call-logs/a%2Fb%20c',
    )
    expect(parseRecordDialogHash('#call-logs/a%2Fb%20c').name).toBe('a/b c')
    for (const hash of ['', '#tasks', '#tasks/', '#comments/C-1', '#leads/L-1'])
      expect(parseRecordDialogHash(hash)).toBeNull()
  })

  it('reads and writes ?standard=1 after the name, for the standard body', () => {
    expect(getRecordDialogHash('CRM Task', 'a?b', true)).toBe(
      '#tasks/a%3Fb?standard=1',
    )
    expect(parseRecordDialogHash('#tasks/a%3Fb?standard=1')).toEqual({
      doctype: 'CRM Task',
      name: 'a?b',
      standard: true,
    })
    expect(parseActivityHash('#call-logs/c1?standard=1')).toEqual({
      tab: 'calls',
      anchor: 'c1',
    })
  })

  it('keeps ?standard=1 when a record address becomes a hash over another page', () => {
    const deal = resolve('/deals/D-1')
    const to = resolve('/tasks/7?standard=1')
    expect(getRecordDialogRedirect(to, deal).hash).toBe('#tasks/7?standard=1')
    afterRecordDialogNavigation(fakeRouter(), to, resolve('/tasks/view/list'))
    expect(recordDialog.value).toMatchObject({ name: '7', standard: true })
  })

  it('opens the standard body at the same address, in place of this one', () => {
    const local = fakeRouter()
    const list = resolve('/tasks/view/list')
    openStandardRecordDialog(local, {
      doctype: 'CRM Task',
      name: '7',
      path: '/tasks/7?viewType=list',
      under: list,
    })
    expect(router.resolve(local.replace.mock.lastCall[0]).href).toBe(
      '/crm/tasks/7?viewType=list&standard=1',
    )
    local.currentRoute = { value: resolve('/deals/D-1?x=1#tasks/7') }
    openStandardRecordDialog(local, { doctype: 'CRM Task', name: '7' })
    expect(local.replace).toHaveBeenLastCalledWith({
      path: '/deals/D-1',
      query: { x: '1' },
      hash: '#tasks/7?standard=1',
    })
  })

  it('leaves Settings, Search and tabs their own hashes', () => {
    expect(parseRecordDialogHash('#settings/email-accounts')).toBeNull()
    expect(parseRecordDialogHash('#search')).toBeNull()
    expect(parseActivityHash('#settings/email-accounts').tab).toBe('')
  })

  it("opens the record page's tab of the doctype", () => {
    expect(parseActivityHash('#call-logs/c1')).toEqual({
      tab: 'calls',
      anchor: 'c1',
    })
    expect(parseActivityHash('#notes/n1').tab).toBe('notes')
  })

  it("keeps the hash through a guard's redirect", () => {
    const to = resolve('/deals#tasks/7')
    expect(withLayerHash(to, { name: 'Deals' })).toEqual({
      name: 'Deals',
      hash: '#tasks/7',
    })
    expect(withLayerHash(resolve('/deals#tasks'), { name: 'Deals' })).toEqual({
      name: 'Deals',
    })
  })
})

describe('record dialog writes', () => {
  it('reload what lists the doctype, or anything for no doctype', async () => {
    const tasks = vi.fn()
    const any = vi.fn()
    const scope = effectScope()
    scope.run(() => {
      onRecordDialogWrite('CRM Task', tasks)
      onRecordDialogWrite(null, any)
    })
    announceRecordDialogWrite('FCRM Note')
    await nextTick()
    expect(tasks).not.toHaveBeenCalled()
    expect(any).toHaveBeenCalledTimes(1)
    announceRecordDialogWrite('CRM Task')
    await nextTick()
    expect(tasks).toHaveBeenCalledTimes(1)
    scope.stop()
  })
})

describe('getRecordBodyProps', () => {
  it('gives a body its own props, the record, edit and setHeader', () => {
    const edit = vi.fn()
    const props = getRecordBodyProps(
      { component: {}, props: { compact: true, doc: 'ignored' } },
      { doctype: 'CRM Call Log', name: 'c1', doc: { name: 'c1' }, edit },
    )
    expect(props).toMatchObject({
      compact: true,
      doctype: 'CRM Call Log',
      name: 'c1',
      doc: { name: 'c1' },
      edit,
    })
    expect(() => props.setHeader({ primary: {} })).not.toThrow()
  })
})
