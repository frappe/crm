// The record page's right-click menus: each surface's items, in order, with the gates of the buttons they come from.
import { afterEach, describe, expect, it, vi } from 'vitest'

const { create, linkExisting } = vi.hoisted(() => ({
  create: vi.fn(),
  linkExisting: vi.fn(),
}))
vi.mock('@/data/linkedList', () => ({
  useLinkedListCreate: () => ({ create, dialog: {} }),
}))
vi.mock('@/utils/componentDialogs', () => ({
  showComponentDialog: linkExisting,
}))

import { singleKeysOn } from '@/composables/singleKeys'
import {
  editFieldItem,
  editSectionItem,
  fromMenuOptions,
  getDetailsGroups,
  getFieldGroups,
  getSectionGroups,
  getTabActionItems,
  getTabGroups,
  inSentence,
  menuShortcut,
  useMenuAim,
} from '@/components/ContextMenu/recordMenu'
import { getLinkedListItems } from '@/components/GenericRecord/linkedListActions'
import { getInitialSelection } from '@/components/CustomizeDialog/initialSelection'
import { SHORTCUTS, getShortcutCombo } from '@/utils/shortcuts'

afterEach(() => {
  singleKeysOn.value = true
  vi.clearAllMocks()
})

const labels = (groups) =>
  groups.map((group) => group.items.map((i) => i.label))

const arrange = { label: 'Arrange page', onClick: vi.fn() }
// a manager sees the Edit items, a sales user does not
const menuFor = ({ isManager = true, isComputer = true } = {}) => ({
  arrangeItem: () => (isComputer ? arrange : null),
  editItem: (label, part, selection) =>
    isManager && isComputer
      ? { label, part, selection, onClick: vi.fn() }
      : null,
  isOn: () => true,
})

describe('tab headers', () => {
  const runAction = vi.fn()

  it('Details: Edit details for a manager, then Arrange page', () => {
    const details = { value: 'details' }
    expect(
      labels(getTabGroups(details, { runAction, menu: menuFor() })),
    ).toEqual([['Edit details', 'Arrange page']])
    const groups = getTabGroups(details, {
      runAction,
      menu: menuFor({ isManager: false }),
    })
    expect(labels(groups)).toEqual([['Arrange page']])
  })

  it("Activity: the New menu's items by their tabs' labels, with keys, then Arrange page", () => {
    const activity = {
      value: 'activity',
      action: {
        label: 'New',
        items: [
          {
            key: 'email',
            label: 'Email',
            fullLabel: 'New email',
            shortcut: SHORTCUTS.email,
          },
          { key: 'task', label: 'Task', shortcut: SHORTCUTS.task },
        ],
      },
    }
    const groups = getTabGroups(activity, { runAction, menu: menuFor() })
    expect(labels(groups)).toEqual([['New email', 'Task'], ['Arrange page']])
    expect(groups[0].items.map((item) => item.shortcut)).toEqual(['E', 'T'])
    groups[0].items[1].onClick()
    expect(runAction).toHaveBeenCalledWith(activity.action.items[1])
  })

  it('a one-action tab: its action; a tab the user may not add to: Arrange page only', () => {
    const tasks = {
      value: 'tasks',
      action: { key: 'task', label: 'New task', shortcut: SHORTCUTS.task },
    }
    expect(labels(getTabGroups(tasks, { runAction, menu: menuFor() }))).toEqual(
      [['New task'], ['Arrange page']],
    )
    const readOnly = { value: 'tasks' }
    expect(
      labels(getTabGroups(readOnly, { runAction, menu: menuFor() })),
    ).toEqual([['Arrange page']])
  })

  it('a linkedList tab: New and Add existing, then Arrange page', () => {
    const quotations = { value: 'Quotations', linkedList: {} }
    const linkedListItems = [
      { label: 'New Quotation' },
      { label: 'Add existing Quotation' },
    ]
    expect(
      labels(
        getTabGroups(quotations, {
          runAction,
          linkedListItems,
          menu: menuFor(),
        }),
      ),
    ).toEqual([['New Quotation', 'Add existing Quotation'], ['Arrange page']])
  })

  it('an empty tab body lists its actions only', () => {
    const notes = { value: 'notes', action: { key: 'note', label: 'New note' } }
    expect(getTabActionItems(notes, runAction).map((i) => i.label)).toEqual([
      'New note',
    ])
    expect(getTabActionItems({ value: 'activity' }, runAction)).toEqual([])
  })

  it('a phone has no Arrange page, so a read-only tab has no menu', () => {
    const groups = getTabGroups(
      { value: 'tasks' },
      { runAction, menu: menuFor({ isComputer: false }) },
    )
    expect(groups).toEqual([])
  })
})

describe('a linkedList', () => {
  const linkedList = (permissions) => ({ resource: { data: { permissions } } })
  const args = (permissions, addExisting = true) => ({
    doctype: 'CRM Deal',
    fieldname: 'organization',
    value: 'Acme',
    label: 'Deal',
    addExisting,
    linkedList: linkedList(permissions),
    onLinked: vi.fn(),
  })

  it('offers New and Add existing as the user may', () => {
    const both = getLinkedListItems(args({ create: 1, write: 1 }))
    expect(both.map((item) => item.label)).toEqual([
      'New Deal',
      'Add existing Deal',
    ])
    expect(
      getLinkedListItems(args({ create: 1, write: 1 }, false)).map(
        (i) => i.label,
      ),
    ).toEqual(['New Deal'])
    expect(getLinkedListItems(args({ write: 1 })).map((i) => i.label)).toEqual([
      'Add existing Deal',
    ])
    expect(getLinkedListItems(args({}))).toEqual([])
  })

  it('creates and links through the same handlers as its + button', () => {
    const [newDeal, existing] = getLinkedListItems(
      args({ create: 1, write: 1 }),
    )
    newDeal.onClick()
    expect(create).toHaveBeenCalledOnce()
    existing.onClick()
    expect(linkExisting).toHaveBeenCalledOnce()
  })
})

describe('a field', () => {
  const editItem = { label: 'Edit field…', onClick: vi.fn() }
  const open = vi.fn()
  const copy = vi.fn()

  it('a Link with a value: Open {value}, Copy {label}, Edit field…', () => {
    const groups = getFieldGroups({
      label: 'Organization',
      shown: 'Acme Corp',
      open,
      copy,
      editItem,
    })
    expect(labels(groups)).toEqual([
      ['Open Acme Corp'],
      ['Copy organization'],
      ['Edit field…'],
    ])
  })

  it('a plain field with a value: Copy, and Edit field… for a manager only', () => {
    const plain = { label: 'Website', shown: 'acme.com', open: null, copy }
    expect(labels(getFieldGroups({ ...plain, editItem }))).toEqual([
      ['Copy website'],
      ['Edit field…'],
    ])
    expect(labels(getFieldGroups({ ...plain, editItem: null }))).toEqual([
      ['Copy website'],
    ])
  })

  it("an empty field for a sales user has no menu, so the browser's shows", () => {
    expect(
      getFieldGroups({
        label: 'Website',
        shown: '',
        open: null,
        copy,
        editItem: null,
      }),
    ).toEqual([])
  })

  it('names the field as a sentence does', () => {
    expect(inSentence('Annual Revenue')).toBe('annual revenue')
    expect(inSentence('GSTIN')).toBe('GSTIN')
    expect(inSentence('Email ID')).toBe('email ID')
  })

  it("opens the Customize dialog on the field's part with it selected", () => {
    const menu = menuFor()
    expect(editFieldItem(menu, 'Side Panel', 'website')).toMatchObject({
      label: 'Edit field…',
      part: 'Side Panel',
      selection: { fieldname: 'website' },
    })
    expect(
      editFieldItem(menuFor({ isManager: false }), 'Details', 'x'),
    ).toBeNull()
  })
})

describe('a section', () => {
  it('a side panel section: Collapse or Expand as it stands, Edit fields in this section…, Arrange page', () => {
    const menu = menuFor()
    const toggle = vi.fn()
    const item = editSectionItem(menu, 'Side Panel', 'contact_details')
    expect(item.selection).toEqual({ section: 'contact_details' })
    expect(
      labels(
        getSectionGroups({
          isOpen: true,
          toggle,
          editItem: item,
          arrangeItem: arrange,
        }),
      ),
    ).toEqual([
      ['Collapse section'],
      ['Edit fields in this section…', 'Arrange page'],
    ])
    const closed = getSectionGroups({
      isOpen: false,
      toggle,
      editItem: null,
      arrangeItem: arrange,
    })
    expect(labels(closed)).toEqual([['Expand section'], ['Arrange page']])
  })

  it('a Details section has no Collapse; space in no section is the Details menu', () => {
    const groups = getSectionGroups({
      editItem: editSectionItem(menuFor(), 'Details', 'deal_info'),
      arrangeItem: arrange,
    })
    expect(labels(groups)).toEqual([
      ['Edit fields in this section…', 'Arrange page'],
    ])
    expect(labels(getDetailsGroups(menuFor()))).toEqual([
      ['Edit details', 'Arrange page'],
    ])
  })
})

describe('the header', () => {
  it("lists ⋯'s groups, its submenus and Delete's key", () => {
    const remove = vi.fn()
    const details = vi.fn()
    const groups = fromMenuOptions([
      {
        group: 'More 1',
        hideLabel: true,
        options: [{ label: 'Copy record URL', onClick: vi.fn() }],
      },
      {
        group: 'Customize',
        options: [
          {
            label: 'Edit fields',
            submenu: [{ label: 'Details', onClick: details }],
          },
        ],
      },
      {
        group: 'More 3',
        hideLabel: true,
        options: [
          {
            label: 'Delete',
            theme: 'red',
            shortcut: SHORTCUTS.deleteRecord,
            onClick: remove,
          },
        ],
      },
    ])
    expect(groups.map((group) => group.label)).toEqual([
      undefined,
      'Customize',
      undefined,
    ])
    groups[1].items[0].items[0].onClick()
    expect(details).toHaveBeenCalledOnce()
    expect(groups[2].items[0]).toMatchObject({
      theme: 'red',
      shortcut: getShortcutCombo(SHORTCUTS.deleteRecord),
    })
  })
})

describe('key hints', () => {
  it('drop single keys while they are off in Preferences', () => {
    expect(menuShortcut(SHORTCUTS.task)).toBe('T')
    singleKeysOn.value = false
    expect(menuShortcut(SHORTCUTS.task)).toBeUndefined()
    expect(menuShortcut(SHORTCUTS.deleteRecord)).toBe(
      getShortcutCombo(SHORTCUTS.deleteRecord),
    )
  })
})

describe('the Customize dialog opened from a menu', () => {
  const state = {
    fields: { website: {}, industry: {} },
    sections: [{ name: 'about' }, { name: 'contact' }],
  }

  it('selects the field, else the section, that was right-clicked', () => {
    expect(getInitialSelection(state, { fieldname: 'website' })).toEqual({
      fieldname: 'website',
      selector: '[data-field][data-fieldname="website"]',
    })
    expect(getInitialSelection(state, { section: 'contact' })).toEqual({
      section: state.sections[1],
      selector: '[data-section-name="contact"]',
    })
  })

  it('selects nothing the part does not have', () => {
    expect(getInitialSelection(state, { fieldname: 'gone' })).toBeNull()
    expect(getInitialSelection(state, { section: 'gone' })).toBeNull()
    expect(getInitialSelection(state, {})).toBeNull()
  })
})

describe('useMenuAim', () => {
  const event = (props) => ({ target: { id: 'row' }, button: 0, ...props })
  const getAim = (target) => target.id

  it('aims on the right button before the contextmenu event, so the menu draws its items first', () => {
    const aim = useMenuAim(getAim)
    aim.onPointerdown(event({ button: 2 }))
    expect(aim.aimed.value).toBe('row')
  })

  it("aims on a Mac's Control-click, not on a left click", () => {
    const aim = useMenuAim(getAim)
    aim.onPointerdown(event())
    expect(aim.aimed.value).toBe(null)
    aim.onPointerdown(event({ ctrlKey: true }))
    expect(aim.aimed.value).toBe('row')
  })

  it("aims on contextmenu for a keyboard's menu key", () => {
    const aim = useMenuAim(getAim)
    aim.onContextmenu(event())
    expect(aim.aimed.value).toBe('row')
  })
})
