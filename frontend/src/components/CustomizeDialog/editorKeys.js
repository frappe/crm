import { useEventListener } from '@vueuse/core'

/**
 * The Customize editor's keys, wherever focus is in what holds it (`root`),
 * even after the focused row went away: Esc calls `onEscape`, Alt+Arrow moves
 * what is selected. In a dialog, the keys are the dialog's; on a page, they
 * reach it while no layer (menu, popover, dialog) is over the page. A menu or
 * a confirm over it keeps its own keys.
 */
export function useEditorKeys(root, getEditor, onEscape) {
  useEventListener(window, 'keydown', (event) => {
    const layer = root.value?.closest('[data-dismissable-layer]') || null
    const scope = layer || root.value
    const isOurs =
      scope?.contains(event.target) || event.target === document.body
    if (!isOurs || event.defaultPrevented) return
    if (event.key === 'Escape') {
      // an open list (Links to, Type) or a layer over the editor (a condition's editor) takes this Esc for itself,
      // also when focus fell to the page as a list in it closed
      if (event.target.getAttribute?.('aria-expanded') === 'true') return
      if ((getTopLayer() || null) !== layer) return
      event.preventDefault()
      onEscape()
    } else if (event.altKey && event.key.startsWith('Arrow')) {
      if (event.target.closest?.('input, textarea, [contenteditable]')) return
      event.preventDefault()
      getEditor()?.stepSelection(event.key.slice(5).toLowerCase())
    }
  })
}

// reka marks every dismissable layer (dialog, popover, list) and portals each new one after the last
function getTopLayer() {
  const layers = document.querySelectorAll('[data-dismissable-layer]')
  return layers[layers.length - 1]
}
