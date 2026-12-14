// A generic list row's right-click menu: Open, Open in new tab and Copy link,
// the list script's row actions, then the bulk actions for that record with
// Delete last; inside a multi-selection, the selection's bulk actions.
import { getBulkOptions } from '@/utils/bulkLayout'

const FIELD_SELECTOR =
  'input, textarea, select, [contenteditable]:not([contenteditable="false"])'

/** Whether a right-click keeps the browser's own menu: Shift held, in a field, or on selected text. */
export function keepsBrowserMenu(event, textSelection = window.getSelection()) {
  if (event.shiftKey) return true
  if (event.target?.closest?.(FIELD_SELECTOR)) return true
  return (
    Boolean(textSelection?.toString()) &&
    textSelection.containsNode(event.target, true)
  )
}

/** Whether the menu acts on the selection rather than on the right-clicked row. */
export function isSelectionMenu(name, selection) {
  return selection.length > 1 && selection.includes(name)
}

/**
 * The menu's option groups. `bulk` is the bulk layout for the records the
 * menu acts on; `selectionCount` is set when that is a multi-selection.
 */
export function getRowContextMenu({
  selectionCount = 0,
  rowOptions = [],
  bulk,
  open,
  openInNewTab,
  copyLink,
}) {
  const bulkGroups = [
    { group: '', hideLabel: true, options: getBulkOptions(bulk) },
    {
      group: '',
      hideLabel: true,
      options: bulk.trash ? [{ ...trashOption(bulk.trash), theme: 'red' }] : [],
    },
  ].filter((group) => group.options.length)

  if (selectionCount > 1 && bulkGroups.length) {
    const [first, ...rest] = bulkGroups
    const label = __('{0} selected', [selectionCount])
    return [{ ...first, group: label, hideLabel: false }, ...rest]
  }
  const openGroup = {
    group: '',
    hideLabel: true,
    options: [
      { label: __('Open'), icon: 'lucide-arrow-up-right', onClick: open },
      {
        label: __('Open in new tab'),
        icon: 'lucide-external-link',
        onClick: openInNewTab,
      },
      { label: __('Copy link'), icon: 'lucide-link', onClick: copyLink },
    ],
  }
  const rowGroup = { group: '', hideLabel: true, options: rowOptions }
  return [openGroup, rowGroup, ...bulkGroups].filter(
    (group) => group.options.length,
  )
}

function trashOption({ label, icon, onClick }) {
  return { label, icon, onClick }
}
