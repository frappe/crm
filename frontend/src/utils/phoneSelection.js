// The phone list's Select mode: a long-press on a row or card turns it on with
// that record picked, and its Actions sheet is the record's menu when one is picked.
import { standardPageItem } from '@/pageFiles/standardPage'
import { toggleName } from '@/utils/genericListKeys'

/** Select mode after a long-press on `name`: on, with it picked; while selecting, it toggles as a tap does. */
export function pickOnLongPress({ selecting, selection }, name) {
  if (!selecting) return { selecting: true, selection: [name] }
  return { selecting, selection: toggleName(selection, name) }
}

/** Select mode after a group's Select N: on, with the group's rows picked; Deselect N drops them. */
export function pickGroup({ selecting, selection }, names) {
  const allPicked = names.every((name) => selection.includes(name))
  if (allPicked) {
    return {
      selecting,
      selection: selection.filter((name) => !names.includes(name)),
    }
  }
  return { selecting: true, selection: [...new Set([...selection, ...names])] }
}

/** Unpicking the last row ends Select mode; Select starts with none picked, so only a drop to none counts. */
export function endsSelect(before = [], after = []) {
  return before.length > 0 && after.length === 0
}

/**
 * The Actions sheet's groups for one picked record: Open standard page (where
 * an app's page replaces the record page), Copy link and the list script's row
 * actions, then the bulk actions, then Delete (`theme: 'red'`).
 */
export function getOneRecordSheet({
  openStandard = null,
  copyLink,
  rowOptions = [],
  bulkOptions,
}) {
  const isRed = (option) => option.theme === 'red'
  return [
    [
      standardPageItem(openStandard),
      { label: __('Copy link'), icon: 'lucide-link', onClick: copyLink },
      ...rowOptions,
    ].filter(Boolean),
    bulkOptions.filter((option) => !isRed(option)),
    bulkOptions.filter(isRed),
  ]
    .filter((options) => options.length)
    .map((options) => ({ group: '', hideLabel: true, options }))
}
