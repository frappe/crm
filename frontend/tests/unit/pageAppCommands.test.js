// Other apps' crm_pages folders: their commands (page.<app>.<command>) and their page layers
import { reactive } from 'vue'
import { PageSchema } from '@/pageScripts/core/schema'
import { createPage } from '@/pageScripts/core/page'
import { schemaJson } from '@/pageScripts/schema'

const listResources = {}
// what each layer's onOpen saw, in the order the layers ran
const opened = []
const makeCall = vi.fn()

vi.mock('virtual:app-pages', () => ({
  views: {
    whatsapp: {
      wa_message: { record: 'dialog', views: ['list', 'cards'] },
      crm_lead: {
        tabs: { events: { when: 'never' }, chat: { when: 'always' } },
      },
    },
    telephony: {
      wa_message: { views: ['list'] },
      crm_lead: { tabs: { chat: { when: 'calls' } }, default_view: 'kanban' },
    },
    // on the bench, not installed on the site
    helpdesk: { crm_lead: { record: 'dialog' } },
  },
  default: {
    telephony: {
      'commands.js': async () => ({
        default: {
          makeCall: {
            args: '({number})',
            doc: 'Start a call in the call bar.',
            run: (page, { number }) => makeCall(number),
          },
        },
      }),
      'doctypes/project_brief/record.js': async () => ({
        default: {
          onOpen: () => opened.push('telephony'),
          header: { approve: { label: 'Approve (telephony)' } },
        },
      }),
    },
    whatsapp: {
      'commands.js': async () => {
        throw new Error('broken file')
      },
      'doctypes/project_brief/record.js': async () => ({
        default: {
          onOpen: () => opened.push('whatsapp'),
          header: {
            approve: { label: 'Approve', icon: 'lucide-check', run: () => {} },
          },
        },
      }),
    },
    // on the bench, not installed on the site
    helpdesk: {
      'commands.js': async () => ({
        default: { openTicket: { args: '()', doc: '', run: () => {} } },
      }),
      'doctypes/project_brief/record.js': async () => ({
        default: { onOpen: () => opened.push('helpdesk') },
      }),
    },
  },
}))
vi.mock('@/data/userLayout', () => ({
  USER_LAYOUT: 'user-layout',
  getUserLayout: () => ({ data: {}, promise: Promise.resolve() }),
  hasUserLayout: () => false,
}))
vi.mock('frappe-ui', () => ({
  createListResource: (options) => {
    listResources[options.filters.view] = options
    return { list: { promise: Promise.resolve() }, fetch: vi.fn() }
  },
  createResource: vi.fn(),
  call: vi.fn(),
  toast: { error: vi.fn(), success: vi.fn(), info: vi.fn() },
}))
vi.mock('@/stores/global', () => ({
  globalStore: () => ({ $dialog: vi.fn(), $socket: {}, makeCall }),
}))
vi.mock('@/stores/meta', () => ({ getMeta: () => ({ doctypesMeta: {} }) }))
vi.mock('@/pageScripts/meta', () => ({
  getDoctypeFields: async () => ({
    names: ['status'],
    childDoctypes: {},
    childClasses: {},
  }),
  getDynamicNames: async () => null,
}))
vi.mock('@/router', () => ({
  default: {
    push: vi.fn(),
    replace: vi.fn(),
    beforeEach: vi.fn(),
    afterEach: vi.fn(),
    onError: vi.fn(),
    currentRoute: { value: {} },
  },
}))
vi.mock('@/utils/renderFieldLayoutDialog', () => ({
  renderFieldLayoutDialog: vi.fn(),
}))

// installed in this order: WhatsApp before CRM, as on a site that added CRM later
const BOOT = {
  apps: ['whatsapp', 'crm', 'telephony'],
  owners: { project_brief: 'whatsapp' },
}
window.page_apps = BOOT

const { loadCommands } = await import('@/pageFiles/apps')
const { getLayerApps, getPageApps } = await import('@/pageFiles/layers')
const { getScript } = await import('@/data/script')
const { getDoctypeViews, mergeViews } = await import('@/pageFiles/views')

describe('installed apps', () => {
  it('counts the installed apps only, in installed order', () => {
    expect(getPageApps(BOOT)).toEqual(['whatsapp', 'crm', 'telephony'])
    expect(getPageApps({})).toEqual(['crm'])
  })

  it("puts a doctype's owner first, then the others in installed order", () => {
    expect(getLayerApps('Project Brief', BOOT)).toEqual([
      'whatsapp',
      'crm',
      'telephony',
    ])
    const crmOwns = { ...BOOT, owners: { crm_lead: 'crm' } }
    expect(getLayerApps('CRM Lead', crmOwns)).toEqual([
      'crm',
      'whatsapp',
      'telephony',
    ])
  })

  it("layers views.json on the owner's, in installed order", () => {
    const boot = { ...BOOT, owners: { wa_message: 'whatsapp' } }
    expect(getDoctypeViews('WA Message', boot)).toEqual({
      record: 'dialog',
      views: ['list'],
    })
    expect(getDoctypeViews('WA Message', {})).toEqual({})
  })

  it("layers another app's views.json on a CRM doctype after CRM's", () => {
    const boot = { ...BOOT, owners: { crm_lead: 'crm' } }
    const views = getDoctypeViews('CRM Lead', boot)
    expect(views.tabs).toEqual({
      events: { when: 'never' },
      whatsapp: { when: 'saved record, WhatsApp enabled for CRM' },
      chat: { when: 'calls' },
    })
    expect(Object.keys(views.panelSections)).toEqual([
      'next_step',
      'lost_reason_section',
    ])
    expect(views.default_view).toBe('kanban')
    // helpdesk is on the bench but not installed
    expect(views.record).toBeUndefined()
    expect(getDoctypeViews('CRM Lead', {}).tabs.events).toEqual({
      when: 'saved record',
    })
  })

  it('replaces keys and merges tabs and panelSections by name', () => {
    expect(
      mergeViews([
        { record: 'dialog', views: ['list'], tabs: { a: 1, b: 2 } },
        { views: ['list', 'cards'], tabs: { b: 3, c: 4 } },
        {},
        { panelSections: { s: 5 }, default_view: 'cards' },
      ]),
    ).toEqual({
      record: 'dialog',
      views: ['list', 'cards'],
      default_view: 'cards',
      tabs: { a: 1, b: 3, c: 4 },
      panelSections: { s: 5 },
    })
  })
})

describe('app commands', () => {
  it("loads each installed app's commands.js, leaving out a broken one", async () => {
    const report = vi.fn()
    const commands = await loadCommands({ boot: BOOT, report })
    expect(Object.keys(commands)).toEqual(['crm', 'telephony'])
    expect(Object.keys(commands.crm)).toEqual(['openSettings'])
    expect(commands.telephony.makeCall.args).toBe('({number})')
    expect(report).toHaveBeenCalledWith(
      "CRM: could not load the whatsapp app's commands.js",
      expect.any(Error),
    )
  })

  it('leaves out an app on the bench that the site has not installed', async () => {
    const commands = await loadCommands({ boot: BOOT, report: () => {} })
    expect(commands.helpdesk).toBeUndefined()
  })

  function pageWith(commands, view = 'Form') {
    const report = vi.fn()
    const schema = new PageSchema(schemaJson, { view })
    return { page: createPage({ commands }, schema, report), report }
  }

  it('runs page.<app>.<command> with the page and one object of named arguments', () => {
    const run = vi.fn()
    const { page } = pageWith({ telephony: { makeCall: { run } } })
    page.telephony.makeCall({ number: '+91 99' })
    expect(run).toHaveBeenCalledWith(page, { number: '+91 99' })
    page.telephony.makeCall()
    expect(run).toHaveBeenLastCalledWith(page, {})
  })

  it("reports a command the app does not have, with the app's commands", () => {
    const { page, report } = pageWith({ telephony: { makeCall: {} } })
    page.telephony.makeCal({ number: '1' })
    expect(report).toHaveBeenCalledWith(
      expect.objectContaining({
        path: 'page.telephony.makeCal',
        code: 'unknown_command',
        known: ['telephony.makeCall'],
      }),
    )
  })

  it('reports an app that is not installed as an unknown command', () => {
    const { page, report } = pageWith({})
    page.telephony.makeCall({ number: '1' })
    expect(report).toHaveBeenCalledWith(
      expect.objectContaining({
        path: 'page.telephony',
        code: 'unknown_command',
      }),
    )
  })

  it('skips a command on a view it does not list', () => {
    const run = vi.fn()
    const commands = { whatsapp: { openChat: { views: ['Form'], run } } }
    const { page, report } = pageWith(commands, 'List')
    page.whatsapp.openChat()
    expect(run).not.toHaveBeenCalled()
    expect(report).toHaveBeenCalledWith(
      expect.objectContaining({ code: 'not_on_page' }),
    )
  })
})

describe('app layers', () => {
  it('runs the owner, then the other apps in installed order, then site scripts', async () => {
    opened.length = 0
    const document = reactive({ doc: { name: 'PB-1', status: 'Open' } })
    const { setupScript } = getScript('Project Brief')
    listResources.Form.onSuccess([
      {
        name: 'site',
        dt: 'Project Brief',
        view: 'Form',
        is_standard: 0,
        script: `export default {
          onOpen: (page) => page.telephony.makeCall({ number: '+91 1' }),
          header: { approve: { label: 'Approve (site)' } },
        }`,
      },
    ])
    const controllers = await setupScript(document, {})
    expect(controllers.map((c) => c._scriptName)).toEqual([
      'whatsapp/doctypes/project_brief/record',
      'telephony/doctypes/project_brief/record',
      'site',
    ])
    for (const controller of controllers) await controller.onLoad?.()
    expect(opened).toEqual(['whatsapp', 'telephony'])
    expect(makeCall).toHaveBeenCalledWith('+91 1')
    // each later layer patches the owner's action
    const approve = document.actions.find((action) => action.name === 'approve')
    expect(approve.label).toBe('Approve (site)')
  })
})
