import fs from 'fs'
import path from 'path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { addSkeleton, moveStylesheets } from '../../startup/plugin.js'
import { rememberHome, rememberSidebar } from '@/utils/startup'

const html = addSkeleton(
  fs.readFileSync(
    path.resolve(import.meta.dirname, '../../index.html'),
    'utf8',
  ),
)
const script = html.match(/<script>([\s\S]*?)<\/script>/)[1]

const root = () => document.querySelector('.startup')
const hasClass = (name) => root().classList.contains(name)
const has = (selector) => Boolean(root().querySelector(selector))

function start(address = '/crm/', width = 1280) {
  window.history.replaceState(null, '', address)
  window.innerWidth = width
  document.body.innerHTML = '<div class="startup"></div>'
  new Function(script)()
}

describe('the startup skeleton', () => {
  beforeEach(() => {
    vi.useFakeTimers()
    localStorage.clear()
    delete window.crm_setup_pending
    delete window.translated_messages
  })
  afterEach(() => {
    window.crmStartup.end()
    vi.useRealTimers()
  })

  it('leaves once the app is drawn', () => {
    start()
    window.crmStartup.end()
    vi.advanceTimersByTime(200)
    expect(root()).toBeNull()
  })

  it('offers Retry on a failure', () => {
    start()
    window.crmStartup.fail()
    expect(hasClass('startup-failed')).toBe(true)
    expect(root().textContent).toContain('CRM could not load')
    expect(root().querySelector('button').textContent).toBe('Retry')
  })

  it('offers Retry when the app script does not download', () => {
    start()
    const app = document.createElement('script')
    app.type = 'module'
    document.body.appendChild(app)
    app.dispatchEvent(new Event('error'))
    expect(hasClass('startup-failed')).toBe(true)
  })

  it('offers Retry after 15 seconds, and still leaves when the app is drawn', () => {
    start()
    vi.advanceTimersByTime(14999)
    expect(hasClass('startup-failed')).toBe(false)
    vi.advanceTimersByTime(1)
    expect(root().textContent).toContain('CRM is taking longer than usual')
    window.crmStartup.end()
    vi.advanceTimersByTime(200)
    expect(root()).toBeNull()
  })

  it('translates its text', () => {
    window.translated_messages = { Retry: 'Erneut versuchen' }
    start()
    window.crmStartup.fail()
    expect(root().querySelector('button').textContent).toBe('Erneut versuchen')
  })

  it('follows the saved theme and sidebar', () => {
    start()
    expect(hasClass('startup-dark')).toBe(false)
    localStorage.setItem('theme', 'dark')
    localStorage.setItem('isSidebarCollapsed', 'true')
    start()
    expect(hasClass('startup-dark')).toBe(true)
    expect(hasClass('startup-rail')).toBe(true)
  })

  it.each([
    ['/crm/', '.startup-home'],
    ['/crm/leads', '.startup-table'],
    ['/crm/leads/view/list?view=12', '.startup-table'],
    ['/crm/app/project', '.startup-table'],
    ['/crm/tasks/12', '.startup-table'],
    ['/crm/tasks/12/page', '.startup-record'],
    ['/crm/deals/CRM-DEAL-1', '.startup-record'],
  ])('draws the shape of %s', (address, shape) => {
    start(address)
    expect(has(shape)).toBe(true)
  })

  it('draws no rows on a kanban or a page of its own', () => {
    start('/crm/deals/view/kanban')
    expect(has('.startup-controls')).toBe(true)
    expect(has('.startup-table')).toBe(false)
    start('/crm/calendar')
    expect(has('.startup-controls')).toBe(false)
  })

  it('draws the bottom bar and no sidebar on a phone', () => {
    start('/crm/', 390)
    expect(has('.startup-side')).toBe(false)
    expect(has('.startup-phone-bar')).toBe(true)
    expect(has('.startup-phone-row')).toBe(true)
  })

  it('draws no shell on the setup', () => {
    start('/crm/setup')
    expect(root().children).toHaveLength(0)
  })

  it('marks the open page, in the sidebar as it was last time', () => {
    localStorage.setItem(
      'crm_startup_sidebar',
      JSON.stringify([
        { top: 129, width: 36, page: '' },
        { top: 161, width: 80, page: 'deals' },
      ]),
    )
    start('/crm/deals')
    const active = root().querySelectorAll('.startup-active')
    expect(active).toHaveLength(1)
    expect(active[0].style.top).toBe('161px')
  })

  it('draws the standard sidebar when what it kept is broken', () => {
    localStorage.setItem('crm_startup_sidebar', '{broken')
    start('/crm/leads')
    expect(root().querySelectorAll('.startup-active')).toHaveLength(1)
  })

  describe('the widgets of Home', () => {
    const cells = () =>
      [...root().querySelectorAll('.startup-cell')].map(({ style }) => [
        style.left,
        style.top,
        style.width,
        style.height,
      ])
    const layout = [
      { x: 0, y: 0, w: 10, h: 6 },
      { x: 10, y: 0, w: 10, h: 9 },
      { x: 0, y: 6, w: 10, h: 7 },
    ]
    const keep = (value) =>
      localStorage.setItem('crm_startup_home', JSON.stringify(value))

    it('are the standard two on a first visit', () => {
      localStorage.removeItem('crm_startup_home')
      start()
      expect(cells()).toHaveLength(2)
    })

    it('are where they were last time', () => {
      keep(layout)
      start()
      expect(cells()).toEqual([
        ['0%', '0px', '50%', '252px'],
        ['50%', '0px', '50%', '378px'],
        ['0%', '252px', '50%', '294px'],
      ])
    })

    it('are in one column when the page is narrow', () => {
      keep(layout)
      start('/crm/', 1000)
      expect(cells()).toEqual([
        ['0%', '0px', '100%', '252px'],
        ['0%', '252px', '100%', '378px'],
        ['0%', '630px', '100%', '294px'],
      ])
    })

    it('are none when Home has none', () => {
      keep([])
      start()
      expect(cells()).toHaveLength(0)
    })
  })

  it('has nothing Jinja reads as its own', () => {
    expect(html).not.toMatch(/\{[{%#]/)
  })
})

describe('moveStylesheets', () => {
  it('moves the stylesheets after the boot script, in order', () => {
    const moved = moveStylesheets(
      '<head><link rel="icon" href="i.png"><link rel="stylesheet" crossorigin href="a.css">' +
        '<link rel="stylesheet" href="b.css"></head><body><script>boot</script></body>',
    )
    const [head, body] = moved.split('</head>')
    expect(head).toBe('<head><link rel="icon" href="i.png">')
    expect(body.indexOf('boot')).toBeLessThan(body.indexOf('a.css'))
    expect(body.indexOf('a.css')).toBeLessThan(body.indexOf('b.css'))
  })
})

describe('rememberSidebar', () => {
  function addRow(sidebar, tag, label, href) {
    const row = document.createElement(tag)
    if (href) row.href = href
    row.textContent = label
    row.getBoundingClientRect = () => ({ top: 129.4, width: 223 })
    sidebar.append(row)
  }

  it('keeps places and pages, never names', () => {
    document.body.innerHTML = '<div data-sidebar-pages></div>'
    const sidebar = document.body.firstChild
    addRow(sidebar, 'a', 'Leads', '/crm/leads/view/list')
    addRow(sidebar, 'a', 'Secret view', '/crm/leads/view/list?view=12')
    addRow(sidebar, 'button', 'Public Views')
    rememberSidebar()
    const kept = localStorage.getItem('crm_startup_sidebar')
    expect(kept).not.toMatch(/Secret|Public/)
    expect(
      JSON.parse(kept).map(({ top, page, title }) => [top, page, title]),
    ).toEqual([
      [129, 'leads', false],
      [129, null, false],
      [129, null, true],
    ])
  })
})

describe('rememberHome', () => {
  it('keeps places and sizes only, without the gaps the grid closes', () => {
    rememberHome([
      { i: 'leads', x: 0, y: 0, w: 7, h: 6 },
      { i: 'deals', x: 7, y: 0, w: 7, h: 9 },
      { i: 'no_next_step', x: 0, y: 12, w: 14, h: 8, minW: 3 },
    ])
    expect(JSON.parse(localStorage.getItem('crm_startup_home'))).toEqual([
      { x: 0, y: 0, w: 7, h: 6 },
      { x: 7, y: 0, w: 7, h: 9 },
      { x: 0, y: 9, w: 14, h: 8 },
    ])
  })

  it('does not fail when the storage is full', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    const setItem = vi
      .spyOn(Storage.prototype, 'setItem')
      .mockImplementation(() => {
        throw new DOMException('full', 'QuotaExceededError')
      })
    expect(() => rememberHome([{ x: 0, y: 0, w: 7, h: 6 }])).not.toThrow()
    setItem.mockRestore()
    warn.mockRestore()
  })
})
