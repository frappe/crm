import { afterMenuCloses } from '@/components/GenericRecord/customize/menuFocus'
import { dialog } from 'frappe-ui'
import { group, keyHint } from './menuItems'
import { tabLabel } from './tabMoves'

/**
 * A form part's tab menu (right-click, and ⋯ in the tab's panel) and Remove
 * tab. `editor` is a useLayoutEditor; `partLabel` names the part and
 * `doctypeLabel` the record type in Remove's question.
 */
export function useTabMenus(editor, { partLabel, doctypeLabel }) {
  const { tabs, state } = editor

  function tabMenu(tab) {
    const isOnly = state.tabs.length < 2
    return [
      group('move', [
        {
          label: __('Move left'),
          icon: 'lucide-arrow-left',
          disabled: !tabs.canMove(tab, -1),
          onClick: () => tabs.move(tab, -1),
          slots: keyHint('Alt ←'),
        },
        {
          label: __('Move right'),
          icon: 'lucide-arrow-right',
          disabled: !tabs.canMove(tab, 1),
          onClick: () => tabs.move(tab, 1),
          slots: keyHint('Alt →'),
        },
      ]),
      group('tab', [
        {
          label: __('Rename'),
          icon: 'lucide-pencil',
          // the menu hands focus back to its trigger as it closes; rename after that
          onClick: () => afterMenuCloses(() => tabs.rename.start(tab)),
        },
        {
          label: __('Add tab after'),
          icon: 'lucide-plus',
          onClick: () => afterMenuCloses(() => tabs.add(tab)),
        },
        {
          label: __('Remove tab'),
          icon: 'lucide-trash-2',
          theme: 'red',
          disabled: isOnly,
          onClick: () => removeTab(tab),
          slots: isOnly ? keyHint(__('Last tab')) : undefined,
        },
      ]),
    ]
  }

  /** An empty tab goes at once; one with sections asks first, as its fields leave the layout. */
  function removeTab(tab) {
    const contents = tabs.getContents(tab)
    if (!contents.sections) return tabs.remove(tab)
    dialog.confirm({
      title: __('Remove {0}?', [tabLabel(tab)]),
      message: getRemoveMessage(contents),
      confirmLabel: __('Remove tab'),
      cancelLabel: __('Cancel'),
      theme: 'red',
      onConfirm: () => tabs.remove(tab),
    })
  }

  function getRemoveMessage({ sections, fields }) {
    const part = partLabel
    if (!fields)
      return sections === 1
        ? __('Its one section leaves the {0} layout.', [part])
        : __('Its {0} sections leave the {1} layout.', [sections, part])
    const sectionCount =
      sections === 1 ? __('1 section') : __('{0} sections', [sections])
    const fieldCount = fields === 1 ? __('1 field') : __('{0} fields', [fields])
    return __(
      'Its {0} and {1} leave the {2} layout. The fields stay on the {3}.',
      [sectionCount, fieldCount, part, doctypeLabel],
    )
  }

  return { tabMenu, removeTab }
}

/** "Move to tab ▸" for a section's menu: the part's other tabs; none with one tab. */
export function moveToTabItem(editor, section) {
  const others = editor.state.tabs.filter((tab) => tab.name !== section.tab)
  if (!editor.tabs.openTab.value || !others.length) return null
  return {
    label: __('Move to tab'),
    icon: 'lucide-corner-up-right',
    submenu: others.map((tab) => ({
      label: tabLabel(tab),
      onClick: () => editor.tabs.moveSection(section, tab),
    })),
  }
}
