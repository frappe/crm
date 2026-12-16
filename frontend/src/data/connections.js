import { useListCreate, useListScript } from '@/data/listScript'
import { computed, effectScope, onScopeDispose, reactive, watch } from 'vue'

/**
 * The Connections section's New: a doctype's list scripts run the first time
 * the user creates one from here, and their `create` gets `values`; else
 * Quick Entry. `onCreated` runs after a create, and when a script's dialog
 * closes. Mount each of `dialogs` (`component`, `props`, `defaults`) while
 * its `show` is set.
 */
export function useConnectionCreate(onCreated) {
  const scope = effectScope()
  onScopeDispose(() => scope.stop())
  const creators = reactive(new Map())

  function getCreator(doctype) {
    if (!creators.has(doctype)) {
      creators.set(
        doctype,
        scope.run(() => makeCreator(doctype, onCreated)),
      )
    }
    return creators.get(doctype)
  }

  async function create(doctype, values) {
    const { script, create } = getCreator(doctype)
    const done = await create(values)
    if (typeof script.create === 'function' || done?.ownRun) onCreated()
  }

  const dialogs = computed(() =>
    [...creators.values()].map((creator) => creator.dialog),
  )

  return { create, dialogs }
}

function makeCreator(doctype, onCreated) {
  const script = useListScript(
    doctype,
    reactive({ data: null, reload: onCreated }),
  )
  const { create, dialog } = useListCreate(doctype, script, onCreated)
  // a script's dialog may have created a record when it closes
  watch(
    () => dialog.show,
    (show) => show || onCreated(),
  )
  return { script, create, dialog }
}
