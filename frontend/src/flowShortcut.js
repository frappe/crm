// Flow's launcher opens its panel on Cmd/Ctrl+I. CRM shows Flow on its Chat page, so the key is
// off here. The launcher listens on the window in the capture phase and has no switch for the key.
// This listener is added first, because this module runs before the launcher's script, which
// Frappe puts at the end of the page.
window.addEventListener(
  'keydown',
  (event) => {
    // an editor keeps the key for italic, as the launcher lets it
    if (isFlowKey(event) && !event.composedPath()[0]?.isContentEditable)
      event.stopImmediatePropagation()
  },
  true,
)

// as the launcher reads it: by the letter typed, or by the key's place on a layout with no
// Latin letters
function isFlowKey(event) {
  if (!(event.metaKey || event.ctrlKey) || event.altKey || event.shiftKey)
    return false
  return /^[!-~]$/.test(event.key)
    ? event.key.toLowerCase() === 'i'
    : event.code === 'KeyI'
}
