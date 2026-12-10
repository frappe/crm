import { onBeforeUnmount, toValue, watchEffect } from 'vue'

/**
 * While the calling component lives, the browser tab shows `title` (a ref or
 * getter), else the page's own title. What the page under it sets meanwhile,
 * as a list's `usePageMeta`, is kept and comes back when it unmounts.
 */
export function useTabTitle(title) {
  let pageTitle = document.title
  let shown = ''

  function show() {
    shown = toValue(title) || pageTitle
    if (document.title !== shown) document.title = shown
  }

  // a title the page sets is its own, under ours
  const observer = new MutationObserver(() => {
    if (document.title === shown) return
    pageTitle = document.title
    show()
  })
  const element = document.querySelector('title')
  if (element) {
    observer.observe(element, {
      childList: true,
      characterData: true,
      subtree: true,
    })
  }
  watchEffect(show)

  onBeforeUnmount(() => {
    observer.disconnect()
    document.title = pageTitle
  })
}
