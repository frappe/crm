// An app's page in place of a doctype's record page, list page or record dialog form (views.json "record", "list", "body")
import router from '@/router'
import { getReplacement, isStandardRoute } from '@/pageFiles/pages'
import { getPageProblems, getViewsProblems } from '@/pageFiles/views'
import { getDoctypeRoute } from '@/utils/doctypeRoutes'
import { rememberRoute, readRecent } from '@/utils/recentRecords'
import { standardPageCommands } from '@/components/CommandPalette/standardPageCommands'
import { getLinkGroups } from '@/components/Layouts/sidebarMenu'
import {
  getStandardPageOpener,
  getStandardRecordOpener,
} from '@/pageFiles/standardPage'
import { getCardMenu } from '@/utils/cards'
import { getOneRecordSheet } from '@/utils/phoneSelection'
import { getRowContextMenu } from '@/utils/rowContextMenu'

const Page = { name: 'TrackerPage', render: () => null }
const pageFile = (extra = {}) => ({
  default: { component: async () => ({ default: Page }), ...extra },
})

vi.mock('virtual:app-pages', () => ({
  views: {
    alpha: {
      site_visit: { record: 'tracker', list: 'board' },
      fcrm_note: { body: 'note-card' },
      todo: { body: 'todo-card' },
      broken_doc: { record: 'broken' },
      missing_doc: { record: 'nowhere' },
    },
    beta: {
      site_visit: { record: 'beta-tracker' },
      fcrm_note: { record: 'dialog' },
    },
  },
  default: {
    alpha: {
      'doctypes/site_visit/pages/tracker.js': async () => pageFile(),
      'doctypes/site_visit/pages/board.js': async () =>
        pageFile({ title: 'Visit board' }),
      'doctypes/fcrm_note/pages/note-card.js': async () => pageFile(),
      'doctypes/todo/pages/todo-card.js': async () => pageFile(),
      'doctypes/broken_doc/pages/broken.js': async () => {
        throw new Error('no chunk')
      },
    },
    beta: {
      'doctypes/site_visit/pages/beta-tracker.js': async () => pageFile(),
    },
  },
}))

const slugs = {
  'site-visit': 'Site Visit',
  'broken-doc': 'Broken Doc',
  'fcrm-note': 'FCRM Note',
}

beforeEach(() => {
  window.doctype_slugs = slugs
  window.page_apps = { apps: ['crm', 'alpha', 'beta'], owners: {} }
  vi.spyOn(console, 'error').mockImplementation(() => {})
})

afterEach(() => {
  vi.restoreAllMocks()
})

describe('getReplacement', () => {
  it('gives no page where no views.json names one', () => {
    expect(getReplacement('CRM Lead', 'record')).toBeNull()
    expect(getReplacement('Site Visit', 'body')).toBeNull()
  })

  it('takes the last layer that sets a key, and logs the clash once', () => {
    const first = getReplacement('Site Visit', 'record')
    expect(first).toMatchObject({ app: 'beta', page: 'beta-tracker' })
    getReplacement('Site Visit', 'record')
    const clashes = console.error.mock.calls.filter(([text]) =>
      text.includes('more than one app'),
    )
    expect(clashes).toEqual([
      [
        'CRM: more than one app sets "record" in Site Visit\'s views.json. The beta app\'s "beta-tracker" shows; ignored: alpha.',
      ],
    ])
  })

  it('keeps one component per page file, so a render never remounts it', () => {
    expect(getReplacement('Site Visit', 'record').component).toBe(
      getReplacement('Site Visit', 'record').component,
    )
  })

  it('replaces the list page, and names the tab by the page file once it loaded', async () => {
    const list = getReplacement('Site Visit', 'list')
    expect(list).toMatchObject({ app: 'alpha', page: 'board', title: null })
    expect(await list.component.__asyncLoader()).toBe(Page)
    expect(getReplacement('Site Visit', 'list').title).toBe('Visit board')
  })

  it('leaves "record": "dialog" to the record dialog', () => {
    expect(getReplacement('FCRM Note', 'record')).toBeNull()
  })

  it('takes a body only for a doctype whose records open in a dialog', () => {
    expect(getReplacement('FCRM Note', 'body')).toMatchObject({
      app: 'alpha',
      page: 'note-card',
    })
    expect(getReplacement('ToDo', 'body')).toBeNull()
    expect(console.error).toHaveBeenCalledWith(
      expect.stringContaining(
        'sets "body" for ToDo, whose records do not open in a dialog',
      ),
    )
  })

  it('shows the standard page when the page file is missing', () => {
    expect(getReplacement('Missing Doc', 'record')).toBeNull()
    getReplacement('Missing Doc', 'record')
    expect(console.error).toHaveBeenCalledOnce()
    expect(console.error.mock.calls[0][0]).toContain(
      'has no doctypes/missing_doc/pages/nowhere.js',
    )
  })

  it('shows the standard page once the page fails to load', async () => {
    const broken = getReplacement('Broken Doc', 'record')
    const component = await broken.component.__asyncLoader()
    expect(component.render()).toBeNull()
    expect(console.error.mock.calls[0][0]).toContain(
      'could not load the page alpha/doctypes/broken_doc/pages/broken.js',
    )
    expect(getReplacement('Broken Doc', 'record')).toBeNull()
  })

  it('counts only installed apps', () => {
    window.page_apps = { apps: ['crm'], owners: {} }
    expect(getReplacement('Site Visit', 'record')).toBeNull()
  })
})

describe('the standard page', () => {
  it('has its own address, ?standard=1, from the one URL builder', () => {
    const record = getDoctypeRoute('Site Visit', 'SV-1', { standard: true })
    expect(router.resolve(record).href).toBe('/crm/site-visit/SV-1?standard=1')
    expect(isStandardRoute(router.resolve(record))).toBe(true)
    const list = getDoctypeRoute('Site Visit', null, {
      viewType: 'kanban',
      view: 'v1',
      standard: true,
    })
    expect(router.resolve(list).href).toBe(
      '/crm/site-visit/view/kanban?view=v1&standard=1',
    )
    expect(isStandardRoute(router.resolve('/site-visit/SV-1'))).toBe(false)
  })

  it('is a palette command only on a replaced page', () => {
    const [command] = standardPageCommands(router.resolve('/site-visit/SV-1'))
    expect(command).toMatchObject({ title: 'Open standard page' })
    expect(router.resolve(command.to).href).toBe(
      '/crm/site-visit/SV-1?standard=1',
    )
    const [list] = standardPageCommands(router.resolve('/site-visit/view/list'))
    expect(router.resolve(list.to).href).toBe(
      '/crm/site-visit/view/list?standard=1',
    )
    expect(
      standardPageCommands(router.resolve('/site-visit/SV-1?standard=1')),
    ).toEqual([])
    const [note] = standardPageCommands(router.resolve('/notes/N-1'))
    expect(router.resolve(note.to).href).toBe('/crm/notes/N-1?standard=1')
    expect(standardPageCommands(router.resolve('/tasks/T-1'))).toEqual([])
  })

  it("opens from a record's or a list link's route only where an app's page replaces it", () => {
    const push = vi.spyOn(router, 'push').mockResolvedValue()
    getStandardPageOpener(router, '/site-visit/SV-1?viewType=kanban')()
    expect(router.resolve(push.mock.lastCall[0]).href).toBe(
      '/crm/site-visit/SV-1?viewType=kanban&standard=1',
    )
    const list = getDoctypeRoute('Site Visit', null, { view: 'v1' })
    getStandardPageOpener(router, list)()
    expect(router.resolve(push.mock.lastCall[0]).href).toBe(
      '/crm/site-visit?view=v1&standard=1',
    )
    // a record dialog whose body an app's page replaces
    getStandardRecordOpener(router, 'FCRM Note', { path: '/notes/N-1' })()
    expect(router.resolve(push.mock.lastCall[0]).href).toBe(
      '/crm/notes/N-1?standard=1',
    )
    expect(getStandardPageOpener(router, '/tasks/T-1')).toBeNull()
    expect(getStandardPageOpener(router, '/site-visit/SV-1?standard=1')).toBe(
      null,
    )
    expect(getStandardPageOpener(router, '/leads/view/list')).toBeNull()
    const record = getDoctypeRoute('Site Visit', 'SV-2', { viewType: 'list' })
    getStandardRecordOpener(router, 'Site Visit', record)()
    expect(router.resolve(push.mock.lastCall[0]).href).toBe(
      '/crm/site-visit/SV-2?viewType=list&standard=1',
    )
    expect(getStandardRecordOpener(router, 'CRM Lead', {})).toBeNull()
  })

  it('is on the menus after Open in new tab, or after Open full page on a card', () => {
    const openStandard = () => {}
    const labels = (groups) =>
      (groups[0].options || groups[0].items).map((option) => option.label)
    const row = getRowContextMenu({
      bulk: { buttons: [], menu: [] },
      open: () => {},
      openInNewTab: () => {},
      openStandard,
      copyLink: () => {},
    })
    expect(labels(row)).toEqual([
      'Open',
      'Open in new tab',
      'Open standard page',
      'Copy link',
    ])
    const link = getLinkGroups({
      openInNewTab: () => {},
      openStandard,
      copyLink: () => {},
    })
    expect(labels(link)).toEqual([
      'Open in new tab',
      'Open standard page',
      'Copy link',
    ])
    const card = getCardMenu({
      open: () => {},
      openStandard,
      copyLink: () => {},
    })
    expect(labels(card)).toEqual(['Open', 'Open standard page', 'Copy link'])
    const sheet = getOneRecordSheet({
      openStandard,
      copyLink: () => {},
      bulkOptions: [],
    })
    expect(labels(sheet)).toEqual(['Open standard page', 'Copy link'])
    const plain = getRowContextMenu({
      bulk: { buttons: [], menu: [] },
      open: () => {},
      openInNewTab: () => {},
      copyLink: () => {},
    })
    expect(labels(plain)).toEqual(['Open', 'Open in new tab', 'Copy link'])
  })

  it('is not kept in the recent records', () => {
    rememberRoute(router.resolve('/site-visit/SV-1?standard=1'), 'a@b.c')
    expect(readRecent('a@b.c')[0]).toMatchObject({
      doctype: 'Site Visit',
      name: 'SV-1',
    })
    expect(Object.keys(readRecent('a@b.c')[0]).sort()).toEqual([
      'doctype',
      'name',
      'used_at',
    ])
  })
})

describe('views.json page keys in the checker', () => {
  const messages = (problems) => problems.map((problem) => problem.message)

  it('takes a page name, and "dialog" for record', () => {
    expect(getViewsProblems({ record: 'doctype', list: 'board' })).toEqual([])
    expect(getViewsProblems({ record: 'dialog', body: 'card' })).toEqual([])
  })

  it('refuses a name that is not one, and "dialog" for list or body', () => {
    expect(
      messages(getPageProblems({ record: '../x', list: 'dialog' })),
    ).toEqual([
      '"record" must name a page file, as "my-page" for pages/my-page.js',
      '"dialog" is only a value of "record"',
    ])
  })

  it('refuses a body without "record": "dialog"', () => {
    expect(getPageProblems({ body: 'card' })).toEqual([
      {
        path: 'body',
        code: 'unknown_item',
        level: 'error',
        message:
          '"body" needs "record": "dialog": it replaces the form in the record dialog',
      },
    ])
  })

  it('refuses a page with no file beside the views.json that names it', () => {
    const pages = { record: ['doctype'], list: [] }
    expect(
      messages(getPageProblems({ record: 'doctype', list: 'board' }, pages)),
    ).toEqual([
      'No page file pages/board.js beside the views.json that sets "list"',
    ])
  })
})
