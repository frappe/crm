import { useResizeObserver } from '@vueuse/core'

/**
 * Measure an email again when its column gets another width. EmailContent
 * (@framework/ui) sets its iframe's height as the email loads, and an email
 * kept folded does not load again.
 */
export function useEmailWidth(body) {
  let width
  useResizeObserver(body, ([{ contentRect }]) => {
    if (contentRect.width === width) return
    const isFirst = width === undefined
    width = contentRect.width
    const iframe = !isFirst && body.value?.querySelector('iframe')
    const page = iframe?.contentDocument?.querySelector('.email-content')
    if (!page) return
    // as EmailContent does; its fade follows the scroll event
    const html = iframe.contentDocument.documentElement
    iframe.style.height = `${html.offsetHeight + 1}px`
    iframe.contentWindow.dispatchEvent(new Event('scroll'))
  })
}
