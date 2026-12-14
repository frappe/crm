import { afterMenuCloses } from '@/components/GenericRecord/customize/menuFocus'
import { h } from 'vue'
import { MAX_COLUMNS } from './layoutMoves'

/**
 * The Customize dialog's menus, one list per kind of target; the ⋯ button and
 * the right-click menu of a target show the same items. `editor` is a
 * useLayoutEditor; `partLabel` names the part in "Remove from …"; `picker`
 * is the part's useAddField, which the Add field items open.
 */
export function useEditorMenus(editor, partLabel, picker) {
  const isForm = editor.isForm
  // the menu hands focus back to its button as it closes; the picker opens after that
  const addField = (label, from) => ({
    label,
    icon: 'lucide-plus',
    onClick: () => afterMenuCloses(() => picker.open(from)),
  })

  function fieldMenu(fieldname) {
    const field = editor.state.fields[fieldname]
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
      group('remove', [
        {
          label: __('Remove from {0}', [partLabel]),
          icon: 'lucide-circle-minus',
          onClick: () => editor.removeField(fieldname),
        },
      ]),
    ].filter(Boolean)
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
    const others = editor.state.sections.filter((section) => section !== place)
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
        submenu: others.map((section) => ({
          label: sectionLabel(section),
          onClick: () => editor.moveFieldToSection(fieldname, section),
        })),
      },
    ].filter(Boolean)
  }

  function sectionMenu(section) {
    const index = editor.sectionIndex(section)
    const isFull = section.columns.length >= MAX_COLUMNS
    return [
      group(
        'move',
        [
          index > 0 && {
            label: __('Move up'),
            icon: 'lucide-arrow-up',
            onClick: () => editor.moveSection(section, -1),
            slots: keyHint('Alt ↑'),
          },
          index < editor.state.sections.length - 1 && {
            label: __('Move down'),
            icon: 'lucide-arrow-down',
            onClick: () => editor.moveSection(section, 1),
            slots: keyHint('Alt ↓'),
          },
        ].filter(Boolean),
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
            onClick: () => editor.addSection(section),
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

  /** A "Fields to add" row: one Add item per section. */
  function addRowMenu(fieldname) {
    return editor.state.sections.map((section) => ({
      label: __('Add to {0}', [sectionLabel(section)]),
      icon: 'lucide-plus',
      onClick: () => editor.addField(fieldname, section),
    }))
  }

  /**
   * New section and New field as plain actions: the empty-space menu and the
   * panel's buttons both draw these, so a trigger moves without touching what
   * the actions do. `onNewField` opens the New field form.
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

function group(key, options) {
  return { group: key, hideLabel: true, options }
}

function keyHint(keys) {
  return {
    suffix: () =>
      h('span', { class: 'ml-auto pl-6 text-base text-ink-gray-5' }, keys),
  }
}
