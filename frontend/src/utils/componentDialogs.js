import { markRaw, ref } from 'vue'

/** The dialogs showComponentDialog opened; ComponentDialogs in GlobalModals draws them. */
export const componentDialogs = ref([])

// a closed dialog stays this long, so its leave transition plays
const LEAVE_MS = 300

let lastKey = 0

/**
 * Show `component`, such as a dialog or a bottom sheet, over any page with
 * `props` and a `v-model` that opens it (`model`: its name, `open` for a
 * `v-model:open`). It goes once it sets the model to false. Its events reach
 * `on<Event>` props, such as `onSave`.
 */
export function showComponentDialog(
  component,
  props = {},
  { model = 'modelValue' } = {},
) {
  componentDialogs.value.push({
    key: ++lastKey,
    component: markRaw(component),
    props,
    model,
    open: true,
  })
}

/** Close a dialog of componentDialogs, and drop it after its leave transition. */
export function closeComponentDialog(dialog) {
  dialog.open = false
  setTimeout(() => {
    componentDialogs.value = componentDialogs.value.filter(
      (shown) => shown.key !== dialog.key,
    )
  }, LEAVE_MS)
}
