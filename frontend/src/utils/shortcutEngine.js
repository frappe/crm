import { isPhone } from '@/composables/phone'
import { singleKeysOn } from '@/composables/singleKeys'
import { isDialogOpen } from '@/utils/dialogs'
import { isAltGraph, matchesShortcut } from '@/utils/shortcuts'

// a checkbox takes no text: Esc after the select-all box still clears
const TYPING_SELECTOR = [
  'input:not([type="checkbox"]):not([type="radio"])',
  'textarea',
  'select',
  '[contenteditable]:not([contenteditable="false"])',
].join(', ')
// a popover (Filter's) has no role: reka's floating wrapper marks it; a tooltip's leaves keys on
const OVERLAY_SELECTOR = [
  '[role="dialog"]',
  '[role="alertdialog"]',
  '[role="menu"]',
  '[data-reka-popper-content-wrapper]:not(:has([role="tooltip"]))',
].join(', ')

/** How long a sequence's second key may take, in ms. */
export const SEQUENCE_TIMEOUT = 1500

const bindings = []
let pending = null
let isListening = false

/**
 * Adds a key binding to the one keydown listener; returns its remover.
 *
 * - `shortcut` (from SHORTCUTS) or `match(event)` names the key.
 * - `action(event)` runs it. The live binding added last wins.
 * - `enabled(event)`: false leaves the key to an earlier binding.
 * - `fallback`: runs only when no other binding takes the key (an app-wide
 *   default a page replaces).
 * - `whileTyping`: a ⌘ / Ctrl combo also runs in a field.
 * - `inDialog`: a ⌘ / Ctrl combo also runs while a CRM dialog is open.
 * - `then(event)`: a sequence; the action for the second key, or null.
 *   `onWait()` runs once the second key is `wait` ms late; the second key
 *   still counts until SEQUENCE_TIMEOUT, unless it lands in a field.
 * - `within()`: the dialog the binding belongs to (an element in it, as the
 *   record dialog's): its keys run while it is the only overlay open.
 * - `last`: runs after every other listener of the key, and only when none
 *   took it; the browser's default stays (⌘↵ in a dialog).
 *
 * A bare key never runs in a field, under a dialog, menu or popover (other
 * than its own `within`), or with ⌘, Ctrl or Alt held. A list's or a
 * record's ⌘ combo (its shortcut's `scope`) keeps out of overlays too, unless
 * it works while typing (⌘S). A phone keeps only the ⌘ / Ctrl combos: a
 * narrow window or a tablet with a keyboard still has ⌘K and ⌘S. With
 * single-key shortcuts off (Preferences), a letter, digit or symbol runs
 * nothing, so no sequence starts either.
 */
export function addShortcut(binding) {
  bindings.push(binding)
  listen()
  return () => {
    const index = bindings.indexOf(binding)
    if (index >= 0) bindings.splice(index, 1)
    if (pending?.binding === binding) dropSequence()
  }
}

/** Whether a key may run now for `binding`: bare keys and ⌘ / Ctrl combos differ. */
export function canRun(event, binding = {}) {
  const own = binding.within?.() || null
  if (isModCombo(event)) {
    if (binding.whileTyping) return binding.inDialog || !isDialogOpen()
    if (isTypingTarget(event.target)) return false
    if (isPageKey(binding)) return !isOverlayOpen(own)
    return binding.inDialog || !isDialogOpen()
  }
  return isBareKey(event) && !isOverlayOpen(own)
}

// a list's or a record's key acts on the page (or its own dialog) under it
function isPageKey(binding) {
  return PAGE_SCOPES.includes(binding.scope || binding.shortcut?.scope)
}

/** A key typed with no ⌘, Ctrl or Alt (AltGr aside), outside a field. */
export function isBareKey(event) {
  if (isModCombo(event) || (event.altKey && !isAltGraph(event))) return false
  return !isTypingTarget(event.target)
}

/** A letter, digit or symbol with no ⌘ or Ctrl (Shift and AltGr allowed): Preferences turns these off. */
export function isSingleKey(event) {
  return !isModCombo(event) && event.key?.length === 1
}

/** Whether `event` holds ⌘ or Ctrl, AltGr's Ctrl aside. */
export function isModCombo(event) {
  return Boolean(event.metaKey || (event.ctrlKey && !isAltGraph(event)))
}

export function isTypingTarget(target) {
  return Boolean(target?.closest?.(TYPING_SELECTOR))
}

/**
 * Whether a dialog, a menu or a popover is open, whose keys come first; the
 * dialog that holds `own` (a binding's `within`) does not count.
 */
export function isOverlayOpen(own = null) {
  if (isDialogOpen()) return true
  const overlays = document.querySelectorAll(OVERLAY_SELECTOR)
  return [...overlays].some((overlay) => !own || !overlay.contains(own))
}

/** The one keydown handler. Exported for tests. */
export function handleKeydown(event) {
  if (event.defaultPrevented || event.isComposing) return
  if (isPhone.value && !isModCombo(event)) return
  if (!singleKeysOn.value && isSingleKey(event)) return
  if (pending && finishSequence(event)) return
  const binding = findBinding(event)
  if (!binding) return
  if (binding.last) return runLast(event, binding)
  event.preventDefault()
  if (binding.then) startSequence(binding)
  else binding.action(event)
}

// after the event has reached every listener: one that took it wins
function runLast(event, binding) {
  setTimeout(() => event.defaultPrevented || binding.action(event))
}

function findBinding(event) {
  const live = bindings.filter(
    (binding) =>
      isMatch(event, binding) &&
      (!binding.enabled || binding.enabled(event)) &&
      canRun(event, binding),
  )
  return live.findLast((binding) => !binding.fallback) || live.at(-1) || null
}

function isMatch(event, binding) {
  return binding.match
    ? Boolean(binding.match(event))
    : matchesShortcut(event, binding.shortcut)
}

function startSequence(binding) {
  dropSequence()
  const wait = binding.onWait
    ? setTimeout(() => binding.onWait(), binding.wait)
    : null
  pending = {
    binding,
    timers: [wait, setTimeout(dropSequence, SEQUENCE_TIMEOUT)],
  }
}

// the second key ends the sequence: true when it ran, else the key goes on as usual
function finishSequence(event) {
  if (MODIFIER_KEYS.has(event.key)) return true
  const { binding } = pending
  dropSequence()
  // what onWait opened may be on screen, before it holds the focus
  const action = isBareKey(event) ? binding.then(event) : null
  if (!action) return false
  event.preventDefault()
  action()
  return true
}

function dropSequence() {
  pending?.timers.forEach(clearTimeout)
  pending = null
}

function listen() {
  if (isListening || typeof window === 'undefined') return
  window.addEventListener('keydown', handleKeydown)
  isListening = true
}

const PAGE_SCOPES = ['list', 'record']
const MODIFIER_KEYS = new Set([
  'Shift',
  'Control',
  'Alt',
  'Meta',
  'AltGraph',
  'CapsLock',
])
