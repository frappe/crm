import router from '@/router'
import { getDoctypeViews, isDialogRecord } from '@/doctypes/views'
import { getFullPageRoute } from '@/utils/doctypeRoutes'
import { getRecordBodyProps } from '@/utils/recordBody'
import {
  afterRecordDialogNavigation,
  announceRecordDialogWrite,
  closeRecordDialog,
  getRecordDialogRedirect,
  onRecordDialogWrite,
  openFullPage,
  recordDialog,
} from '@/utils/recordDialog'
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
  })

  it('leaves a navigation from a page alone, and a full page always', () => {
    const deal = resolve('/deals/D-1')
    expect(getRecordDialogRedirect(resolve('/tasks/7'), deal)).toBeNull()
    expect(
      getRecordDialogRedirect(resolve('/tasks/7/page'), START_LOCATION),
    ).toBeNull()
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

  it('opens over the page it came from, and keeps it when another record opens', () => {
    const local = fakeRouter()
    const deal = resolve('/deals/D-1#tasks')
    afterRecordDialogNavigation(local, resolve('/tasks/7'), deal)
    expect(recordDialog.value).toMatchObject({
      doctype: 'CRM Task',
      name: '7',
      path: '/tasks/7',
      under: deal,
    })
    afterRecordDialogNavigation(
      local,
      resolve('/notes/n1'),
      resolve('/tasks/7'),
    )
    expect(recordDialog.value).toMatchObject({
      doctype: 'FCRM Note',
      under: deal,
    })
    afterRecordDialogNavigation(local, deal, resolve('/notes/n1'))
    expect(recordDialog.value).toBeNull()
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
