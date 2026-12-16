import { createHashLayer } from '@/composables/hashLayer'
import router from '@/router'
import { FIND_FIELD_HASH } from '@/utils/layerHash'

// the page's own hash (its tab) the finder took over, given back on close;
// a page that opened with "#find-field" has none
let taken = { path: null, hash: '' }

const layer = createHashLayer(FIND_FIELD_HASH, undefined, {
  replace: true,
  closedHash: () =>
    taken.path === router.currentRoute.value.path ? taken.hash : '',
})

/**
 * The field finder (FieldFinder.vue) of a record page or the DocType page: open
 * while the URL hash is "#find-field", so a link or a reload opens it. Opening
 * and closing replace the address, so Back never steps through it.
 */
export const isFieldFinderOpen = layer.isOpen

export function openFieldFinder() {
  if (layer.isOpen.value) return Promise.resolve()
  const { path, hash } = router.currentRoute.value
  taken = { path, hash }
  return layer.open()
}

/** Resolves once the address is the page's own again. */
export async function closeFieldFinder() {
  await layer.close()
  taken = { path: null, hash: '' }
}

export function toggleFieldFinder() {
  return layer.isOpen.value ? closeFieldFinder() : openFieldFinder()
}
