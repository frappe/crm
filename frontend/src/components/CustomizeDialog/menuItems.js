import { h } from 'vue'

/** A menu group with no title line. */
export function group(key, options) {
  return { group: key, hideLabel: true, options }
}

/** A menu item's key, or a short note, at its right end. */
export function keyHint(keys) {
  return {
    suffix: () =>
      h('span', { class: 'ml-auto pl-6 text-base text-ink-gray-5' }, keys),
  }
}
