// Draws the shape of the page until the app's first page is ready. plugin.js writes
// this file into index.html, so it runs alone: no imports, and no token classes.
;(() => {
  const SLOW_AFTER = 15000
  const PHONE_WIDTH = 640
  const PLAIN_PAGES =
    'calendar chat dashboard data-import inbox not-permitted notifications welcome'
  // these records open in a dialog over their list
  const DIALOG_RECORDS = 'call-logs notes tasks'
  // the standard sidebar: each row's page and label width
  const STANDARD_ROWS = [
    ['', 36],
    ['dashboard', 67],
    ['leads', 37],
    ['deals', 34],
    ['contacts', 56],
    ['organizations', 85],
    ['notes', 36],
    ['tasks', 35],
    ['calendar', 55],
    ['call-logs', 57],
  ].map(([page, width], index) => ({ page, width, top: 129 + index * 32 }))

  // Home's widgets, in the grid's units: 20 columns, and rows of 42px
  const STANDARD_WIDGETS = [
    { x: 0, y: 0, w: 14, h: 10 },
    { x: 14, y: 0, w: 6, h: 10 },
  ]
  const GRID_WIDTH = 768

  const root = document.querySelector('.startup')
  const isPhone = innerWidth < PHONE_WIDTH
  const words = location.pathname.split('/').slice(2).filter(Boolean)
  if (words[0] === 'app') words.shift()

  // the app's own __ may never load
  const __ = (message) => window.translated_messages?.[message] || message

  function read(key) {
    try {
      return localStorage.getItem(key)
    } catch {
      return null
    }
  }

  function draw(className, children = [], style = {}) {
    const element = document.createElement('div')
    element.className = className
    Object.assign(element.style, style)
    element.append(...children)
    return element
  }

  const toSize = (size) => (typeof size === 'number' ? size + 'px' : size)
  const bar = (width, height, style = {}, className = '') =>
    draw(`startup-bar ${className}`, [], {
      width: toSize(width),
      height: toSize(height),
      ...style,
    })
  const block = (width, className) =>
    bar(width, 28, { borderRadius: '8px' }, className)
  const circle = (size) => bar(size, size, { borderRadius: '50%' })
  const row = (className, children) =>
    draw(`startup-row ${className}`, children)
  const stack = (gap, children, style) =>
    draw('startup-stack', children, { gap: toSize(gap), ...style })
  const times = (count, drawOne) =>
    Array.from({ length: count }, (_, i) => drawOne(i))

  // what utils/startup.js kept from the last visit
  function readList(key) {
    try {
      const list = JSON.parse(read(key))
      return Array.isArray(list) ? list : null
    } catch {
      return null
    }
  }

  function drawSidebarRow({ page, width, top, title }) {
    const isActive = page === (words[0] ?? '')
    const item = row(`startup-item ${isActive ? 'startup-active' : ''}`, [
      ...(title ? [] : [bar(16, 16)]),
      bar(width, 10, {}, 'startup-label'),
    ])
    item.style.top = toSize(top)
    return item
  }

  function drawSidebar() {
    const isRail = read('isSidebarCollapsed') === 'true'
    root.classList.toggle('startup-rail', isRail)
    // a remembered row's place is the open sidebar's
    const kept = isRail ? null : readList('crm_startup_sidebar')
    const rows = kept ?? STANDARD_ROWS
    const brand = row('startup-item', [
      bar(24, 24, { borderRadius: '6px' }),
      bar(32, 12, {}, 'startup-label'),
    ])
    Object.assign(brand.style, { top: '12px', padding: '0 4px' })
    const user = row('startup-item', [
      circle(24),
      bar(88, 10, {}, 'startup-label'),
    ])
    Object.assign(user.style, { bottom: '12px', padding: '0 4px' })
    const explore = drawSidebarRow({ width: 79 })
    explore.style.bottom = '52px'
    return draw('startup-side', [
      brand,
      drawSidebarRow({ width: 43, top: 52 }),
      drawSidebarRow({ width: 78, top: 84 }),
      ...rows.map(drawSidebarRow),
      explore,
      user,
    ])
  }

  function getPage() {
    const [page, name, view] = words
    if (!page) return isPhone ? 'list' : 'home'
    if (PLAIN_PAGES.split(' ').includes(page)) return 'plain'
    if (!name || name === 'view')
      return ['kanban', 'cards'].includes(view) ? 'board' : 'list'
    if (DIALOG_RECORDS.split(' ').includes(page) && view !== 'page')
      return 'list'
    return 'record'
  }

  const HEADS = {
    home: () => [bar(48, 14), block(66, 'startup-push')],
    list: () => [bar(48, 14), bar(64, 14), block(84, 'startup-push')],
    record: () => [
      bar(48, 14),
      bar(104, 14),
      block(28, 'startup-push'),
      block(64),
    ],
    plain: () => [bar(80, 14)],
  }

  function drawHome() {
    const task = () =>
      row('startup-task', [
        circle(32),
        stack(6, [bar('33%', 14), bar('50%', 12)], { flex: 1 }),
        block(96),
      ])
    return draw('startup-home', [
      stack(11, [bar(180, 18), bar(256, 14)]),
      row('startup-title', [bar(200, 16), block(144, 'startup-push')]),
      draw('startup-box', times(5, task)),
      draw('startup-widgets', getWidgets().map(drawWidget)),
    ])
  }

  function getWidgets() {
    const widgets = readList('crm_startup_home') ?? STANDARD_WIDGETS
    const sidebar = root.classList.contains('startup-rail') ? 48 : 240
    if (innerWidth - sidebar - 32 >= GRID_WIDTH) return widgets
    // the grid turns into one column
    let y = 0
    return widgets.map(({ h }) => {
      y += h
      return { x: 0, y: y - h, w: 20, h }
    })
  }

  function drawWidget({ x, y, w, h }) {
    const height = h * 42
    const line = () =>
      row('startup-widget-row', [
        bar('40%', 14),
        bar(48, 14, {}, 'startup-push'),
      ])
    const box = draw('startup-box startup-widget', [
      stack(10, [bar(136, 16), bar('60%', 12)], { marginBottom: '26px' }),
      ...times(Math.max(0, Math.floor((height - 110) / 40)), line),
    ])
    return draw('startup-cell', [box], {
      left: x * 5 + '%',
      top: toSize(y * 42),
      width: w * 5 + '%',
      height: toSize(height),
    })
  }

  const drawControls = () =>
    row('startup-controls', [
      block(160),
      block(160),
      block(160),
      block(84),
      block(73, 'startup-push'),
      block(28),
    ])

  function drawListRow(index) {
    const width = (cell) => 45 + ((index * 7 + cell * 11) % 40) + '%'
    const name = row('', [circle(20), bar(width(0), 12)])
    name.style.gap = '8px'
    const cells = times(5, (cell) => bar(width(cell + 1), 12))
    return row('startup-record-row', [
      bar(14, 14),
      draw('startup-cells', [name, ...cells]),
    ])
  }

  function drawList() {
    const labels = row('startup-record-row', [
      bar(14, 14),
      draw(
        'startup-cells',
        times(6, () => bar(64, 10)),
      ),
    ])
    labels.style.height = '32px'
    const rows = Math.ceil(innerHeight / 40)
    return draw('startup-body', [
      drawControls(),
      draw('startup-table', [labels, ...times(rows, drawListRow)]),
      row('startup-foot', [
        block(158),
        block(86),
        bar(56, 12, {}, 'startup-push'),
      ]),
    ])
  }

  function drawRecord() {
    const field = () => stack(8, [bar(96, 12), bar('100%', 28)])
    const detail = () => {
      const line = row('', [bar(96, 14), bar('auto', 14, { flex: 1 })])
      line.style.gap = '16px'
      return line
    }
    const actions = row(
      '',
      [80, 96, 28, 28, 28].map((width) => block(width)),
    )
    actions.style.gap = '4px'
    return draw('startup-record', [
      draw(
        '',
        [
          row('startup-tabs', [
            bar(64, 16),
            bar(64, 16),
            bar(56, 16),
            bar(96, 16),
          ]),
          draw('startup-form', times(8, field)),
        ],
        { flex: 1, minWidth: 0 },
      ),
      draw('startup-panel', [
        stack(12, [bar(192, 20), bar(96, 14), actions], {
          padding: '16px',
          borderBottom: '1px solid var(--startup-line)',
        }),
        stack(16, times(4, detail), { padding: '16px' }),
      ]),
    ])
  }

  function drawPhoneList() {
    const line = (index) =>
      row('startup-phone-row', [
        circle(32),
        stack(8, [bar(80 + ((index * 5) % 6) * 12, 14), bar(64, 12)], {
          flex: 1,
        }),
        stack(8, [bar(64, 18, { borderRadius: '9px' }), bar(64, 10)]),
      ])
    const controls = row('startup-controls', [
      bar(80, 14),
      bar(56, 14, {}, 'startup-push'),
      bar(48, 14),
    ])
    Object.assign(controls.style, {
      alignItems: 'center',
      height: '44px',
      padding: '0 16px',
      borderBottom: '1px solid var(--startup-line)',
    })
    return draw(
      'startup-body',
      [controls, ...times(Math.ceil(innerHeight / 61), line)],
      {
        overflow: 'hidden',
      },
    )
  }

  const drawPhoneRecord = () =>
    draw('startup-body', [
      stack(
        20,
        times(7, () => stack(8, [bar(96, 12), bar('100%', 28)])),
        { padding: '20px 16px' },
      ),
    ])

  const drawPhoneBar = () =>
    row(
      'startup-phone-bar',
      times(4, () => stack(6, [bar(24, 24), bar(40, 8)])),
    )

  const BODIES = {
    home: drawHome,
    list: isPhone ? drawPhoneList : drawList,
    board: () => draw('startup-body', isPhone ? [] : [drawControls()]),
    record: isPhone ? drawPhoneRecord : drawRecord,
    plain: () => draw('startup-body'),
  }

  function drawMain(body) {
    const page = getPage()
    const head = isPhone
      ? [bar(96, 14), block(28, 'startup-push')]
      : (HEADS[page] ?? HEADS.list)()
    return draw('startup-main', [
      row('startup-head', head),
      body ?? BODIES[page](),
      ...(isPhone ? [drawPhoneBar()] : []),
    ])
  }

  function drawPage(body) {
    root.replaceChildren(...(isPhone ? [] : [drawSidebar()]), drawMain(body))
    root
      .querySelectorAll('.startup-side, .startup-head, .startup-phone-bar')
      .forEach((part) => part.setAttribute('aria-hidden', 'true'))
  }

  function isDark() {
    const theme = read('theme')
    if (theme !== 'system') return theme === 'dark'
    return matchMedia('(prefers-color-scheme: dark)').matches
  }

  function add(parent, tag, text) {
    const element = document.createElement(tag)
    element.textContent = text
    parent.append(element)
    return element
  }

  function showRetry(title, text) {
    const box = draw('startup-stack startup-error')
    box.setAttribute('role', 'alert')
    add(box, 'strong', title)
    add(box, 'span', text)
    add(box, 'button', __('Retry')).onclick = () => location.reload()
    root.classList.add('startup-failed')
    drawPage(box)
  }

  function fail() {
    clearTimeout(slowTimer)
    showRetry(
      __('CRM could not load'),
      __('Check your connection, then try again.'),
    )
  }

  function end() {
    clearTimeout(slowTimer)
    removeEventListener('error', onError, true)
    root.classList.add('startup-end')
    setTimeout(() => root.remove(), 200)
  }

  // the app's script, or a file it imports, did not download
  function onError(event) {
    if (event.target?.type === 'module') fail()
  }

  const slowTimer = setTimeout(
    () =>
      showRetry(
        __('CRM is taking longer than usual'),
        __('It will open as soon as it is ready, or you can try again.'),
      ),
    SLOW_AFTER,
  )

  root.classList.toggle('startup-dark', isDark())
  root.classList.toggle('startup-phone', isPhone)
  if (words[0] !== 'setup') drawPage()
  // the setup has no sidebar; the boot script, which runs after this, says if it is due
  requestAnimationFrame(() => {
    if (window.crm_setup_pending) root.replaceChildren()
  })
  addEventListener('error', onError, true)
  window.crmStartup = { end, fail }
})()
