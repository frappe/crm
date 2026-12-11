import { getCurrentScope, onScopeDispose, unref } from 'vue'
import { addShortcut } from '@/utils/shortcutEngine'

/**
 * Adds a key binding (see addShortcut) for as long as the calling component
 * or scope lives. Called in setup, so a page's binding comes before its
 * children's, which win while they are enabled.
 */
export function useShortcut(binding) {
  const remove = addShortcut(binding)
  if (getCurrentScope()) onScopeDispose(remove)
  return remove
}

/**
 * Several bindings in the older shape, on the one listener:
 *
 * useKeyboardShortcuts({
 *   active: () => true,            // boolean | () => boolean (reactive allowed)
 *   shortcuts: [
 *     { keys: 'Escape', action: close },
 *     { keys: ['Delete', 'Backspace'], action: onDelete },
 *     { match: (e) => matchesShortcut(e, SHORTCUTS.save), guard: (e) => true, action: save },
 *   ],
 *   ignoreTyping: true,            // false: a ⌘ / Ctrl combo also runs in a field
 *   skipWhenDialogOpen: true,      // false: a ⌘ / Ctrl combo also runs over a CRM dialog
 * })
 *
 * A bare key keeps the bare-key rule either way.
 */
export function useKeyboardShortcuts(options) {
  const {
    active = true,
    shortcuts = [],
    ignoreTyping = true,
    skipWhenDialogOpen = true,
  } = options || {}
  const isActive = () =>
    typeof active === 'function' ? active() : unref(active)
  const removers = shortcuts.filter(Boolean).map((definition) =>
    useShortcut({
      match: (event) => matchesDefinition(definition, event),
      enabled: (event) =>
        isActive() && (!definition.guard || definition.guard(event)),
      action: (event) => definition.action?.(event),
      whileTyping: !ignoreTyping,
      inDialog: !skipWhenDialogOpen,
    }),
  )
  return { stop: () => removers.forEach((remove) => remove()) }
}

function matchesDefinition(definition, event) {
  if (definition.match) return definition.match(event)
  const keys = [definition.keys].flat().filter(Boolean)
  return keys.includes(event.key)
}
