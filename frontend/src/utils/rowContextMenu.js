// A generic list row's right-click menu: Open, Open in new tab and Copy link,
// the list script's row actions, then the bulk actions for that record with
// Delete last; inside a multi-selection, the selection's bulk actions. In an
// editable list the right-clicked cell's own group comes first.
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
  cellOptions = [],
  rowOptions = [],
  bulk,
  open,
  openInNewTab,
  copyLink,
}) {
  const cellGroup = { group: '', hideLabel: true, options: cellOptions }
  const bulkGroups = [
    { group: '', hideLabel: true, options: getBulkOptions(bulk) },
    {
      group: '',
      hideLabel: true,
      options: bulk.trash ? [{ ...trashOption(bulk.trash), theme: 'red' }] : [],
    },
  ].filter((group) => group.options.length)

  const selectionGroups = [cellGroup, ...bulkGroups].filter(
    (group) => group.options.length,
  )
  if (selectionCount > 1 && selectionGroups.length) {
    const [first, ...rest] = selectionGroups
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
  return [cellGroup, openGroup, rowGroup, ...bulkGroups].filter(
    (group) => group.options.length,
  )
}

function trashOption({ label, icon, onClick }) {
  return { label, icon, onClick }
}

/**
 * A cell's own options: Edit, Copy, Paste, Clear and Filter by its value. A
 * read-only cell offers Copy and Filter only, a required one no Clear.
 * `filterText` is the value as the cell shows it; none hides Filter.
 */
export function getCellOptions({
  fieldLabel,
  filterText = '',
  isEditable = false,
  isRequired = false,
  edit,
  copy,
  paste,
  clear,
  filter,
}) {
  const options = [
    isEditable && {
      label: __('Edit {0}', [fieldLabel]),
      icon: 'lucide-pencil',
      shortcut: 'Enter',
      onClick: edit,
    },
    {
      label: __('Copy'),
      icon: 'lucide-copy',
      shortcut: 'Mod+C',
      onClick: copy,
    },
    isEditable && {
      label: __('Paste'),
      icon: 'lucide-clipboard-paste',
      shortcut: 'Mod+V',
      onClick: paste,
    },
    isEditable &&
      !isRequired && {
        label: __('Clear'),
        icon: 'lucide-eraser',
        shortcut: 'Delete',
        onClick: clear,
      },
    filterText && {
      label: __('Filter by “{0}”', [shorten(filterText)]),
      icon: 'lucide-filter',
      onClick: filter,
    },
  ]
  return options.filter(Boolean)
}

/** Inside a multi-selection: set or clear the right-clicked column on every selected record. */
export function getSelectionCellOptions({
  count,
  fieldLabel,
  isEditable = false,
  isRequired = false,
  setAll,
  clearAll,
}) {
  if (!isEditable) return []
  const options = [
    {
      label: __('Set {0} for {1}', [fieldLabel, count]),
      icon: 'lucide-pencil',
      onClick: setAll,
    },
  ]
  if (!isRequired) {
    options.push({
      label: __('Clear {0} for {1}', [fieldLabel, count]),
      icon: 'lucide-eraser',
      onClick: clearAll,
    })
  }
  return options
}

const FILTER_TEXT_LENGTH = 24

function shorten(text) {
  return text.length > FILTER_TEXT_LENGTH
    ? `${text.slice(0, FILTER_TEXT_LENGTH - 1)}…`
    : text
}
