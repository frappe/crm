import { builtInPage, DOCTYPE_ICON } from '@/utils/navigation'
import { editor } from './editor'
import { find, isOwn, isSection } from './rows'

/** A blank label shows the one below it. */
export function titleOf(row) {
  const label = row.label?.trim() || find(editor.below, row.key)?.label
  return label ? __(label) : row.link_to || ''
}

/** A lucide name, or a built-in page's own icon component. Sections have none. */
export function iconOf(row) {
  if (isSection(row)) return null
  return row.icon || builtInPage(row)?.icon || DOCTYPE_ICON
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
