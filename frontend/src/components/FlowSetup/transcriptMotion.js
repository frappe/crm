/*
 * How the setup chat moves around the open piece: the scroll after an
 * exchange, the piece's slide under new lines, and the glow on values Flow
 * filled in the piece (`fill_piece`). Pieces mark their fillable parts with
 * the FILL_PART class: frappe-ui controls put a class on their visible box.
 */

// space kept above the exchange, and how much of the piece shows under it
export const SCROLL_GAP = 16
export const PIECE_PEEK = 96
export const SLIDE = {
  duration: 200,
  easing: 'cubic-bezier(0.23, 1, 0.32, 1)',
}
export const FILL_PART = 'fill-part'
export const GLOW_CLASS = 'fill-glow'

/*
 * The scroll top after an exchange under the open piece (content offsets): from
 * the user's question down, far enough to show the piece's top, but never past
 * Flow's newest line. With no exchange the chat follows its end.
 */
export function getScrollTop({ end, view, question, newest, piece }) {
  if (question == null || piece == null) return end
  const showsPiece = piece + PIECE_PEEK - view
  const top = Math.min(
    end,
    (newest ?? question) - SCROLL_GAP,
    Math.max(question - SCROLL_GAP, showsPiece),
  )
  return Math.max(0, top)
}

/* The piece slides from where it was to its new place, under the lines added above it. */
export function slide(element, by) {
  if (!by || !element.animate) return null
  return element.animate(
    [{ transform: `translateY(${-by}px)` }, { transform: 'none' }],
    SLIDE,
  )
}

/* What each fillable part of the piece shows now. */
export function getFillSnapshot(root) {
  const snapshot = new Map()
  for (const element of root?.querySelectorAll(`.${FILL_PART}`) ?? [])
    snapshot.set(element, getFillSignature(element))
  return snapshot
}

/* The fillable parts that changed or came in since the snapshot. */
export function getFilledParts(root, before) {
  return [...getFillSnapshot(root)]
    .filter(([element, signature]) => before.get(element) !== signature)
    .map(([element]) => element)
}

export function glow(elements) {
  for (const element of elements) {
    element.classList.remove(GLOW_CLASS)
    // a reflow restarts the animation on a part that glows again
    void element.offsetWidth
    element.classList.add(GLOW_CLASS)
    element.addEventListener('animationend', endGlow)
  }
}

/* Only the part's own glow ends it: animations of its children bubble up too. */
function endGlow(event) {
  const element = event.currentTarget
  if (event.target !== element || event.animationName !== GLOW_CLASS) return
  element.classList.remove(GLOW_CLASS)
  element.removeEventListener('animationend', endGlow)
}

/* Text, values and checked states, of the part and the controls in it. */
export function getFillSignature(element) {
  const controls = element.querySelectorAll(
    'input, textarea, select, [data-state], [aria-checked]',
  )
  const parts = [element.textContent.trim()]
  for (const control of [element, ...controls]) {
    parts.push(
      control.value ?? '',
      control.checked ?? '',
      control.getAttribute('data-state') ?? '',
      control.getAttribute('aria-checked') ?? '',
    )
  }
  return parts.join('\u0000')
}
