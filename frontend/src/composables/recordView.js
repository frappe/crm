import { getRecordView, rememberScroll, rememberTab } from '@/utils/recordView'
import { ref } from 'vue'

// frames to wait for a cached tab's content to grow tall enough to scroll back
const RESTORE_FRAMES = 20

/**
 * The tab the reader picked on a record and how far each tab was scrolled,
 * kept for the session. `root` is the record's tabs element: a tab scrolls
 * its panel, or the element in it marked `data-record-scroll` (a ScrollArea's
 * viewport when the mark is on one).
 */
export function useRecordView(doctype, name, root) {
  const pickedTab = ref(getRecordView(doctype, name).tab)

  function pickTab(tab) {
    pickedTab.value = tab
    rememberTab(doctype, name, tab)
  }

  function onScroll(event, tab) {
    const element = event.target
    if (element !== getScroller()) return
    rememberScroll(doctype, name, tab, element.scrollTop)
  }

  async function restoreScroll(tab) {
    const top = getRecordView(doctype, name).scroll[tab]
    if (!top) return
    for (let frame = 0; frame < RESTORE_FRAMES; frame++) {
      await new Promise(requestAnimationFrame)
      const scroller = getScroller()
      if (!scroller) continue
      // a column-reverse timeline scrolls up with a negative top
      const room = scroller.scrollHeight - scroller.clientHeight
      if (room < Math.abs(top) && frame < RESTORE_FRAMES - 1) continue
      scroller.scrollTop = top
      return
    }
  }

  function getScroller() {
    const panel = root.value?.querySelector(
      ':scope > [data-slot=tab-panel][data-state=active]',
    )
    const marked = panel?.querySelector('[data-record-scroll]')
    // a marked ScrollArea scrolls its viewport, not its root
    const viewport = marked?.querySelector(
      ':scope > [data-reka-scroll-area-viewport]',
    )
    return viewport || marked || panel
  }

  return { pickedTab, pickTab, onScroll, restoreScroll }
}
