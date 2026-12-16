import { onBeforeUnmount, watch } from 'vue'
import { settingToReveal } from '@/composables/settings'

const CONTROL =
  'input, button, select, textarea, [role="switch"], [role="combobox"]'
// a page loads its data first; past this the setting is not on it
const WAIT_MS = 5000
const MARK_MS = 1800
// the radius Espresso rows use
const RADIUS = 'var(--radius-4)'

/**
 * Brings the setting asked for by `openSettings(page, { setting })` into view
 * once it renders inside `root()`, the box the settings page is drawn in, and
 * marks its row for a moment.
 */
export function useSettingReveal(root) {
  let stop = null
  watch(
    [settingToReveal, root],
    ([setting, element]) => {
      stop?.()
      stop = setting && element ? whenFound(element, setting) : null
    },
    { flush: 'post' },
  )
  onBeforeUnmount(() => stop?.())
}

function whenFound(root, setting) {
  const look = () => {
    const row = findSettingRow(root, setting)
    if (!row) return
    done()
    settingToReveal.value = null
    revealRow(row)
  }
  const observer = new MutationObserver(look)
  const timer = setTimeout(() => {
    done()
    settingToReveal.value = null
  }, WAIT_MS)
  function done() {
    observer.disconnect()
    clearTimeout(timer)
  }
  observer.observe(root, { childList: true, subtree: true })
  look()
  return done
}

/**
 * The row of the setting whose label is a text of its own and whose
 * description sits next to it: the box around both, with its control.
 */
export function findSettingRow(root, { label, description }) {
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT)
  for (let node = walker.nextNode(); node; node = walker.nextNode()) {
    if (node.nodeValue.trim() !== label) continue
    const row = rowOf(node.parentElement, root, collapse(description))
    if (row) return row
  }
  return null
}

function rowOf(element, root, description) {
  let box = element
  for (let step = 0; step < 3 && box && box !== root; step++) {
    if (!description || collapse(box.textContent).includes(description)) {
      const row = box.parentElement
      return row && row !== root && row.querySelector(CONTROL) ? row : box
    }
    box = box.parentElement
  }
  return null
}

function collapse(text) {
  return String(text || '')
    .replace(/\s+/g, ' ')
    .trim()
}

function revealRow(row) {
  row.scrollIntoView({ block: 'center' })
  const color = getComputedStyle(row).getPropertyValue('--surface-gray-2')
  if (!color.trim() || !row.animate) return
  const mark = {
    backgroundColor: color,
    boxShadow: `0 0 0 4px ${color}`,
    borderRadius: RADIUS,
  }
  const clear = {
    backgroundColor: 'transparent',
    boxShadow: '0 0 0 4px transparent',
    borderRadius: RADIUS,
  }
  row.animate([mark, { ...mark, offset: 0.5 }, clear], {
    duration: MARK_MS,
    easing: 'ease-out',
  })
}
