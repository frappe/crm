// The skeleton (startup/skeleton.js) covers the app until its first page is drawn.

const SIDEBAR_KEY = 'crm_startup_sidebar'
const HOME_KEY = 'crm_startup_home'

// a full or blocked storage only costs the next skeleton its shape
function keep(key, value) {
  try {
    localStorage.setItem(key, JSON.stringify(value))
  } catch (error) {
    console.warn('Could not keep the startup skeleton', error)
  }
}

export function endStartup() {
  window.crmStartup?.end()
}

/** Shows Retry in the skeleton's place. Does nothing once the app is drawn. */
export function failStartup(error) {
  console.error('CRM could not start', error)
  window.crmStartup?.fail()
}

/** Keeps the places and widths of the open sidebar's rows, not their names, for the next skeleton. */
export function rememberSidebar() {
  const rows = [
    ...document.querySelectorAll('[data-sidebar-pages] :is(a, button)'),
  ]
    .map(getSidebarRow)
    .filter(Boolean)
  if (rows.length) keep(SIDEBAR_KEY, rows)
}

function getSidebarRow(element) {
  const { top, width } = element.getBoundingClientRect()
  // a row of the rail, or a button inside a row
  if (width < 100) return null
  const label = document.createRange()
  label.selectNodeContents(element.querySelector('.truncate') ?? element)
  const url = element.href && new URL(element.href, window.location.href)
  return {
    top: Math.round(top),
    width: Math.round(label.getBoundingClientRect().width),
    // a page is a link, a section's title a button
    title: element.tagName === 'BUTTON',
    // a saved view is not its page's own row
    page: url && !url.search ? url.pathname.split('/')[2] ?? '' : null,
  }
}

/** Keeps the places and sizes of Home's widgets, in grid units, for the next skeleton. */
export function rememberHome(layouts) {
  keep(HOME_KEY, closeGaps(layouts))
}

// as the grid does: each widget moves up to the one above it
function closeGaps(layouts) {
  const placed = []
  const inOrder = [...layouts].sort((a, b) => a.y - b.y || a.x - b.x)
  for (const { x, w, h } of inOrder) {
    const above = placed.filter((item) => item.x < x + w && x < item.x + item.w)
    const y = Math.max(0, ...above.map((item) => item.y + item.h))
    placed.push({ x, y, w, h })
  }
  return placed
}
