/**
 * Runs `callback` once a menu that just closed has given the focus back to
 * its trigger, as Reka does a task after the menu goes, so what the menu
 * item opens (a name input, an icon picker) keeps the focus. A phone's bottom
 * sheet gives it back after its slide-out: then the first focus outside the
 * sheet counts. A menu that gives no focus back, as one whose trigger cannot
 * take it, runs it after `wait` ms (a sheet after `sheetWait` ms).
 */
export function afterMenuCloses(callback, wait = 120, sheetWait = 600) {
  const isSheet = Boolean(document.querySelector('.bottom-sheet-content'))
  let isDone = false
  const run = () => {
    if (isDone) return
    isDone = true
    document.removeEventListener('focusin', onFocus, true)
    clearTimeout(timer)
    callback()
  }
  const onFocus = ({ target }) => {
    const isBack = isSheet
      ? !target?.closest?.('.bottom-sheet-content')
      : target?.closest?.('[aria-haspopup="menu"]')
    if (isBack) run()
  }
  document.addEventListener('focusin', onFocus, true)
  const timer = setTimeout(run, isSheet ? sheetWait : wait)
}
