import { viewsStore } from '@/stores/views'
import {
  builtInPage,
  DOCTYPE_ICON,
  sectionIcon,
  URL_ICON,
  viewIcon,
} from '@/utils/navigation'
import { editor } from './editor'
import { find, isOwn, isSection, isUrl, isView } from './rows'

/** A blank label shows the one below it, then the saved view's own. */
export function titleOf(row) {
  const label =
    row.label?.trim() ||
    find(editor.below, row.key)?.label ||
    (isView(row) && viewsStore().getView(row.link_to)?.label)
  return label ? __(label) : row.link_to || row.url || ''
}

/** A lucide name, or a built-in page's own icon component. */
export function iconOf(row) {
  if (isSection(row)) return sectionIcon(row)
  if (row.icon) return row.icon
  if (isView(row)) return viewIcon(viewsStore().getView(row.link_to))
  if (isUrl(row)) return URL_ICON
  return builtInPage(row)?.icon || DOCTYPE_ICON
}

export function originOf(row) {
  if (isOwn(row)) {
    return editor.layer === 'site'
      ? __('Added for everyone')
      : __('Added by you')
  }
  if (row.type === 'CRM Page') return __('Built-in page')
  if (fillsItself(row)) return __('Standard section')
  return __('Added for everyone')
}

/** Public Views and Pinned Views: standard sections that fill themselves from saved views. */
export function fillsItself(row) {
  return row.type === 'View Section'
}

/** Under Just me, a row the layer below hid is a site default the user can undo. */
export function isHiddenForEveryone(row) {
  return (
    editor.layer === 'user' &&
    Boolean(row.hidden) &&
    Boolean(find(editor.below, row.key)?.hidden)
  )
}
