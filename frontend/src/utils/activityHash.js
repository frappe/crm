import { isLayerHash } from '@/utils/layerHash'

// "#notes/<note>" opens the Notes tab at that note; "#<name>" is a tab or a timeline row.
// A layer's hash ("#settings/<page>", "#search") names neither.
export function parseActivityHash(hash) {
  if (isLayerHash(hash)) return { tab: '', anchor: '' }
  const [tab, anchor = tab] = (hash || '').replace(/^#/, '').split('/')
  return { tab, anchor }
}

export function activityHashFor(hit) {
  return hit.source_doctype === 'FCRM Note'
    ? `#notes/${hit.hash}`
    : `#${hit.hash}`
}
