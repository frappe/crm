import { afterMenuCloses } from '@/components/GenericRecord/customize/menuFocus'
import { getDeleteFieldItem } from './deleteField'
import { MAX_COLUMNS } from './layoutMoves'
import { group, keyHint } from './menuItems'
import { moveToTabItem } from './tabMenus'
import { sectionsOf, tabLabel } from './tabMoves'

/**
 * The Customize dialog's menus, one list per kind of target; the ⋯ button and
 * the right-click menu of a target show the same items. `editor` is a
 * useLayoutEditor; `partLabel` names the part in "Remove from …"; `picker`
 * is the part's useAddField, which the Add field items open;
 * `openProperties(fieldname)` opens a field's All properties dialog.
 */
export function useEditorMenus(editor, partLabel, picker, openProperties) {
  const isForm = editor.isForm
  // the menu hands focus back to its button as it closes; the picker opens after that
  const addField = (label, from) => ({
    label,
    icon: 'lucide-plus',
    onClick: () => afterMenuCloses(() => picker.open(from)),
  })

  function fieldMenu(fieldname) {
    const field = editor.state.fields[fieldname]
    // a deleted new field's menu may still draw once while it closes
    if (!field) return []
    return [
      group('move', fieldMoves(fieldname)),
      group('add', [addField(__('Add field below'), { fieldname })]),
      editor.state.canChangeFields &&
        group('switches', [
          {
            label: __('Required'),
            icon: 'lucide-asterisk',
            switch: true,
            switchValue: Boolean(field.reqd),
            onClick: (value) => (field.reqd = value ? 1 : 0),
          },
          {
            label: __('Read-only'),
            icon: 'lucide-lock',
            switch: true,
            switchValue: Boolean(field.read_only),
            onClick: (value) => (field.read_only = value ? 1 : 0),
          },
        ]),
      openProperties &&
        group('properties', [
          {
            label: __('All properties'),
            icon: 'lucide-sliders-horizontal',
            // the dialog hands focus back to the menu's button as it closes
            onClick: () => afterMenuCloses(() => openProperties(fieldname)),
          },
        ]),
      group('remove', [
        // a new field is not made until Save, so taking it off deletes it
        {
          label: field.is_new
            ? __('Delete field')
            : __('Remove from {0}', [partLabel]),
          icon: field.is_new ? 'lucide-trash-2' : 'lucide-circle-minus',
          onClick: () => editor.removeField(fieldname),
        },
      ]),
      deleteGroup(fieldname),
    ].filter(Boolean)
  }

  function deleteGroup(fieldname) {
    const item = getDeleteFieldItem(editor, fieldname)
    return item && group('delete', [item])
  }

  function fieldMoves(fieldname) {
    const step = (label, icon, direction, keys) =>
      editor.canStepField(fieldname, direction) && {
        label,
        icon,
        onClick: () => editor.stepField(fieldname, direction),
        slots: keyHint(keys),
      }
    const place = editor.state.sections.find((section) =>
      section.columns.some((column) => column.fields.includes(fieldname)),
    )
    const others = sectionItems(
      (section) => section !== place,
      (section) => ({
        label: sectionLabel(section),
        onClick: () => editor.moveFieldToSection(fieldname, section),
      }),
    )
    return [
      step(__('Move up'), 'lucide-arrow-up', 'up', 'Alt ↑'),
      step(__('Move down'), 'lucide-arrow-down', 'down', 'Alt ↓'),
      isForm &&
        step(
          __('Move to the column before'),
          'lucide-arrow-left',
          'left',
          'Alt ←',
        ),
      isForm &&
        step(
          __('Move to the column after'),
          'lucide-arrow-right',
          'right',
          'Alt →',
        ),
      others.length > 0 && {
        label: __('Move to section'),
        icon: 'lucide-corner-down-right',
        submenu: others,
      },
    ].filter(Boolean)
  }

  function sectionMoves(section) {
    const siblings = editor.tabs.siblingsOf(section)
    const index = siblings.indexOf(section)
    return [
      index > 0 && {
        label: __('Move up'),
        icon: 'lucide-arrow-up',
        onClick: () => editor.moveSection(section, -1),
        slots: keyHint('Alt ↑'),
      },
      index < siblings.length - 1 && {
        label: __('Move down'),
        icon: 'lucide-arrow-down',
        onClick: () => editor.moveSection(section, 1),
        slots: keyHint('Alt ↓'),
      },
    ]
  }

  /** A built-in block (Inbox Panel) has no name or fields to edit: Hide or Show, and its moves. */
  function blockMenu(section) {
    return [
      group('visible', [
        {
          label: section.hidden ? __('Show') : __('Hide'),
          icon: section.hidden ? 'lucide-eye' : 'lucide-eye-off',
          onClick: () => (section.hidden = !section.hidden),
        },
      ]),
      group('move', sectionMoves(section).filter(Boolean)),
    ].filter((item) => item.options.length)
  }

  function sectionMenu(section) {
    if (section.block) return blockMenu(section)
    const isFull = section.columns.length >= MAX_COLUMNS
    return [
      group(
        'move',
        [...sectionMoves(section), moveToTabItem(editor, section)].filter(
          Boolean,
        ),
      ),
      // off is Never; on shows it again, by its saved condition if it has one
      group('switches', [
        {
          label: __('Visible'),
          icon: 'lucide-eye',
          switch: true,
          switchValue: !section.hidden,
          onClick: (value) => (section.hidden = !value),
        },
      ]),
      group(
        'section',
        [
          {
            label: __('Rename'),
            icon: 'lucide-pencil',
            // the menu hands focus back to its button as it closes; rename after that
            onClick: () => afterMenuCloses(() => editor.rename.start(section)),
          },
          isForm && {
            label: __('Columns'),
            icon: 'lucide-columns-3',
            submenu: [1, 2, 3].map((count) => ({
              label: String(count),
              selected: section.columns.length === count,
              onClick: () => editor.setColumnCount(section, count),
            })),
          },
          addField(__('Add field'), { section: section.name }),
          isForm && {
            label: __('Add column'),
            icon: 'lucide-plus',
            disabled: isFull,
            onClick: () => editor.addColumn(section),
            slots: isFull ? keyHint(__('3 at most')) : undefined,
          },
          {
            label: __('Add section below'),
            icon: 'lucide-plus',
            // its name input takes the focus once the menu gave it back
            onClick: () => afterMenuCloses(() => editor.addSection(section)),
          },
          {
            label: __('Remove section'),
            icon: 'lucide-trash-2',
            theme: 'red',
            onClick: () => editor.removeSection(section),
          },
        ].filter(Boolean),
      ),
    ].filter((item) => item.options.length)
  }

  function columnMenu(section, index) {
    const last = section.columns.length - 1
    return [
      group('move', [
        {
          label: __('Move left'),
          icon: 'lucide-arrow-left',
          disabled: index === 0,
          onClick: () => editor.moveColumn(section, index, -1),
          slots: keyHint('Alt ←'),
        },
        {
          label: __('Move right'),
          icon: 'lucide-arrow-right',
          disabled: index === last,
          onClick: () => editor.moveColumn(section, index, 1),
          slots: keyHint('Alt →'),
        },
      ]),
      group('add', [
        addField(__('Add field'), { section: section.name, column: index }),
      ]),
      last > 0 &&
        group('remove', [
          {
            label: __('Remove column'),
            icon: 'lucide-trash-2',
            theme: 'red',
            onClick: () => editor.removeColumn(section, index),
          },
        ]),
    ].filter(Boolean)
  }

  /** A "Fields to add" row: one Add item per section, and Delete field… for a custom field. */
  function addRowMenu(fieldname) {
    const items = sectionItems(
      () => true,
      (section) => ({
        label: __('Add to {0}', [sectionLabel(section)]),
        icon: 'lucide-plus',
        onClick: () => editor.addField(fieldname, section),
      }),
    )
    const remove = deleteGroup(fieldname)
    if (!remove) return items
    const isGrouped = editor.tabs.hasRow.value
    return [...(isGrouped ? items : [group('add', items)]), remove]
  }

  /** The sections `isIn` keeps, as `item(section)` each; under their tab's name while the part has a tab row. */
  function sectionItems(isIn, item) {
    const sections = editor.state.sections.filter(
      (section) => !section.block && isIn(section),
    )
    if (!editor.tabs.hasRow.value) return sections.map(item)
    return editor.state.tabs
      .map((tab) => ({
        group: tabLabel(tab),
        options: sectionsOf(sections, tab.name).map(item),
      }))
      .filter((tabGroup) => tabGroup.options.length)
  }

  /**
   * New section and New field as plain actions: the empty-space menu and the
   * panel's buttons both draw these, so a trigger moves without touching what
   * the actions do. `onNewField` opens the New field form. A menu draws them
   * through `afterMenuCloses`, so the new section's name or the type search
   * keeps the focus the closing menu takes back.
   */
  function createActions(onNewField) {
    return [
      {
        key: 'newSection',
        label: __('New section'),
        icon: 'lucide-plus',
        onClick: () => editor.addSection(),
      },
      editor.state.canChangeFields && {
        key: 'newField',
        label: __('New field'),
        icon: 'lucide-plus',
        onClick: onNewField,
      },
    ].filter(Boolean)
  }

  return { fieldMenu, sectionMenu, columnMenu, addRowMenu, createActions }
}

export function sectionLabel(section) {
  return section.label || __('Untitled section')
}

/** Each Inbox Panel built-in block's icon, as CRM draws that thing elsewhere. */
export const BLOCK_ICONS = {
  // Settings' SLA Policies
  sla: 'lucide-shield-check',
  // the deal page's Contacts section
  contacts_section: 'lucide-users',
  // a lead, as the call summary links it
  person: 'lucide-user-round',
  // Add task
  tasks: 'lucide-square-check',
  // Home's deals widget
  other_deals: 'lucide-handshake',
}
