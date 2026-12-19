import { onBeforeUnmount, reactive, watch } from 'vue'
import { APPLY_TIMES } from '../flowSetup'
import { HOT } from './previewCamera'

/*
 * How the preview plays a save while Flow applies it (flowSetup's `working`):
 * `on` veils the rest of the window and shows the cursor at `region`, `pressed`
 * is its click, `applied` brings the change in and `hot` names the part that
 * glows. `region` stays where the last play was, so the next one glides from it.
 */
export function useApplyPlay(getWorking, getRegion) {
  const play = reactive({
    on: false,
    done: false,
    label: '',
    region: 'overview',
    pressed: false,
    applied: false,
    hot: '',
  })
  let timers = []

  watch(getWorking, (work) => {
    timers.forEach(clearTimeout)
    const on = Boolean(work)
    Object.assign(play, { on, pressed: false, applied: false, hot: '' })
    if (!work) return
    const region = getRegion()
    Object.assign(play, { label: work.label, done: false, region })
    timers = [
      setTimeout(() => (play.pressed = true), APPLY_TIMES.press),
      setTimeout(() => {
        Object.assign(play, { pressed: false, applied: true })
        play.hot = HOT[region] ?? ''
      }, APPLY_TIMES.applied),
      setTimeout(() => (play.hot = ''), APPLY_TIMES.glow),
    ]
  })
  // the label and Done stay while the status line fades out
  watch(
    () => getWorking()?.done,
    (done) => done && (play.done = true),
  )
  onBeforeUnmount(() => timers.forEach(clearTimeout))

  return play
}
