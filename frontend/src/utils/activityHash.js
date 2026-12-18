import { isLayerHash } from '@/utils/layerHash'

// a record dialog's hash ("#call-logs/<name>") opens the record page's tab of that doctype
const DIALOG_TABS = { 'call-logs': 'calls' }

// "#notes/<note>" opens the Notes tab at that note; "#<name>" is a tab or a timeline row.
// A layer's hash ("#settings/<page>", "#search") names neither.
export function parseActivityHash(hash) {
  if (isLayerHash(hash)) return { tab: '', anchor: '' }
  // a record dialog's hash may end in ?standard=1 (utils/recordDialog)
  const address = (hash || '').replace(/^#/, '').split('?')[0]
  const [word, anchor = word] = address.split('/')
  return { tab: DIALOG_TABS[word] || word, anchor }
}

export function activityHashFor(hit) {
  return hit.source_doctype === 'FCRM Note'
    ? `#notes/${hit.hash}`
    : `#${hit.hash}`
}

// The current page at `hash`. A spread route passes both its name and its
// path; vue-router then fills the path from the decoded params, so a record
// named "Grace PR2" got a new path, and the page key, which remounted the page.
export function withHash(route, hash) {
  return { path: route.path, query: route.query, hash }
}
