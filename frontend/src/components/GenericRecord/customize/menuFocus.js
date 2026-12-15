/**
 * Runs `callback` once a menu that just closed has given the focus back to
 * its trigger, as Reka does a task after the menu goes, so what the menu
 * item opens (a name input, an icon picker) keeps the focus. A menu that
 * gives no focus back, as one whose trigger cannot take it, runs it after
 * `wait` ms.
 */
export function afterMenuCloses(callback, wait = 120) {
  let isDone = false
  const run = () => {
    if (isDone) return
    isDone = true
    document.removeEventListener('focusin', onFocus, true)
    clearTimeout(timer)
    callback()
  }
  const onFocus = (event) => {
    if (event.target?.closest?.('[aria-haspopup="menu"]')) run()
  }
  document.addEventListener('focusin', onFocus, true)
  const timer = setTimeout(run, wait)
}
