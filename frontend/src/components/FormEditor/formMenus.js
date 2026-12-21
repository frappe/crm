import { group } from '@/components/CustomizeDialog/menuItems'
import { afterMenuCloses } from '@/components/GenericRecord/customize/menuFocus'
import {
  addSection,
  findField,
  moveField,
  moveSection,
  removeSection,
  setColumns,
} from './formLayout'
import { getRow } from './formModel'

/*
 * The card's menus, as Dropdown options: a field's, a section's (its ⋯ and
 * its right-click), a column's and the form's. They change `model` in place
 * through the same moves as the panel. The host passes what the card does:
 * `select`, `remove(key)`, `rename(kind, key)` and `addHere(section, column)`.
 */
export function createFormMenus({
  model,
  maxColumns,
  select,
  remove,
  rename,
  addHere,
}) {
  const sections = () => model().sections

  function columnsItem(section) {
    return {
      label: __('Columns'),
      icon: 'lucide-columns-2',
      submenu: Array.from({ length: maxColumns() }, (_, index) => ({
        label: String(index + 1),
        selected: section.columns.length === index + 1,
        onClick: () => setColumns(section, index + 1),
      })),
    }
  }

  function fieldMenu(key) {
    const at = findField(sections(), key)
    const column = sections()[at.section].columns[at.column]
    const count = sections()[at.section].columns.length
    const moveTo = (place) =>
      moveField(sections(), key, { section: at.section, ...place })
    return [
      group('edit', [
        {
          label: __('Edit'),
          icon: 'lucide-settings-2',
          onClick: () => select({ kind: 'field', key }),
        },
        {
          label: __('Rename'),
          icon: 'lucide-pencil',
          onClick: () => afterMenuCloses(() => rename('field', key)),
        },
      ]),
      group(
        'move',
        [
          at.index > 0 && {
            label: __('Move up'),
            icon: 'lucide-arrow-up',
            onClick: () => moveTo({ column: at.column, index: at.index - 1 }),
          },
          at.index < column.keys.length - 1 && {
            label: __('Move down'),
            icon: 'lucide-arrow-down',
            onClick: () => moveTo({ column: at.column, index: at.index + 1 }),
          },
          at.column > 0 && {
            label: __('Move to the column before'),
            icon: 'lucide-arrow-left',
            onClick: () => moveTo({ column: at.column - 1 }),
          },
          at.column < count - 1 && {
            label: __('Move to the column after'),
            icon: 'lucide-arrow-right',
            onClick: () => moveTo({ column: at.column + 1 }),
          },
        ].filter(Boolean),
      ),
      group('remove', [
        {
          label: __('Remove from form'),
          icon: 'lucide-x',
          theme: 'red',
          disabled: Boolean(getRow(model(), key)?.locked),
          onClick: () => remove(key),
        },
      ]),
    ].filter((entry) => entry.options.length)
  }

  function sectionMenu(index) {
    const section = sections()[index]
    const isOnly = sections().length === 1
    return [
      group('edit', [
        {
          label: __('Edit'),
          icon: 'lucide-settings-2',
          onClick: () => select({ kind: 'section', key: section.key }),
        },
        {
          label: __('Rename'),
          icon: 'lucide-pencil',
          onClick: () => afterMenuCloses(() => rename('section', section.key)),
        },
      ]),
      group('layout', [
        columnsItem(section),
        {
          label: __('Add field here'),
          icon: 'lucide-plus',
          onClick: () => afterMenuCloses(() => addHere(index, 0)),
        },
      ]),
      group(
        'move',
        [
          index > 0 && {
            label: __('Move up'),
            icon: 'lucide-arrow-up',
            onClick: () => moveSection(sections(), index, -1),
          },
          index < sections().length - 1 && {
            label: __('Move down'),
            icon: 'lucide-arrow-down',
            onClick: () => moveSection(sections(), index, 1),
          },
          {
            label: __('Add section below'),
            icon: 'lucide-plus',
            onClick: () => {
              const added = addSection(sections(), index + 1)
              select({ kind: 'section', key: added.key })
            },
          },
        ].filter(Boolean),
      ),
      group('remove', [
        {
          label: __('Remove section'),
          icon: 'lucide-trash-2',
          theme: 'red',
          disabled: isOnly,
          onClick: () => {
            removeSection(sections(), index)
            select({ kind: 'form' })
          },
        },
      ]),
    ].filter((entry) => entry.options.length)
  }

  function columnMenu(index, column) {
    const section = sections()[index]
    return [
      group('column', [
        {
          label: __('Add field here'),
          icon: 'lucide-plus',
          onClick: () => afterMenuCloses(() => addHere(index, column)),
        },
        columnsItem(section),
        {
          label: __('Edit section'),
          icon: 'lucide-settings-2',
          onClick: () => select({ kind: 'section', key: section.key }),
        },
      ]),
    ]
  }

  function formMenu() {
    return [
      group('form', [
        {
          label: __('Edit form'),
          icon: 'lucide-settings-2',
          onClick: () => select({ kind: 'form' }),
        },
        {
          label: __('Add section'),
          icon: 'lucide-plus',
          onClick: () => {
            const added = addSection(sections())
            select({ kind: 'section', key: added.key })
          },
        },
      ]),
    ]
  }

  return { columnsItem, fieldMenu, sectionMenu, columnMenu, formMenu }
}
