import { FIELDS_BLOCK } from '@/utils/fieldsBlock'
import { spriteIcon } from '@/utils/spriteIcon'
import { h } from 'vue'
import { getLockNote } from './notices'

const DETAILS_TAB = 'details'

/**
 * The Arrange page's menus, the same from an item's ⋯ and from a
 * right-click, as frappe-ui Dropdown and ContextMenu options. Moves come
 * first and stop at the ends; what the team's script fixes in code is off
 * and says "Set by team" (getLockNote). `list` is the item's LayoutList and
 * `scope` 'me' or 'everyone'.
 */

/**
 * A tab: Move left, Move right · Rename, Change icon…, reset · Edit fields…
 * on the Details tab · Hide.
 */
export function getTabMenu(
  list,
  name,
  { scope, onRename, onChangeIcon, onEditFields },
) {
  return withoutEmpty([
    getMoveGroup(list, name, scope, [
      [-1, __('Move left'), 'lucide-arrow-left'],
      [1, __('Move right'), 'lucide-arrow-right'],
    ]),
    getNameGroup(list, name, { scope, onRename, onChangeIcon }),
    group('show', [
      name === DETAILS_TAB && getEditFieldsOption(onEditFields),
      getHideOption(list, name, scope),
    ]),
  ])
}

/**
 * A side panel card: Move up, Move down, Move above or below the line ·
 * Starts collapsed (a switch), or Edit fields… on the Fields card · Hide.
 */
export function getCardMenu(list, name, { scope, onEditFields }) {
  const item = list.items[name]
  const moves = getMoveGroup(list, name, scope, [
    [-1, __('Move up'), 'lucide-arrow-up'],
    [1, __('Move down'), 'lucide-arrow-down'],
  ])
  moves.options.push(getLineOption(list, name, scope))
  const own =
    name === FIELDS_BLOCK
      ? getEditFieldsOption(onEditFields)
      : item.canCollapse && getCollapsedOption(list, name, scope)
  return withoutEmpty([
    moves,
    group('show', [own, getHideOption(list, name, scope)]),
  ])
}

/** A card under the Hidden line: Show, or why it cannot show. */
export function getHiddenCardMenu(list, name, { scope }) {
  const show = {
    label: __('Show'),
    icon: 'lucide-eye',
    onClick: () => list.show(name),
  }
  return [group('show', [list.canChange(name) ? show : locked(show, scope)])]
}

/** A row of the quick actions' Edit list: Move up, Move down · Rename, Change icon…, reset · Hide or Show. */
export function getActionRowMenu(
  list,
  name,
  { scope, onRename, onChangeIcon },
) {
  const isHidden = list.hidden.includes(name)
  const toggle = {
    label: isHidden ? __('Show') : __('Hide'),
    icon: isHidden ? 'lucide-eye' : 'lucide-eye-off',
    onClick: () => (isHidden ? list.show(name) : list.hide(name)),
  }
  return withoutEmpty([
    getMoveGroup(
      list,
      name,
      scope,
      [
        [-1, __('Move up'), 'lucide-arrow-up'],
        [1, __('Move down'), 'lucide-arrow-down'],
      ],
      { isAll: true },
    ),
    getNameGroup(list, name, { scope, onRename, onChangeIcon }),
    group('show', [list.canChange(name) ? toggle : locked(toggle, scope)]),
  ])
}

/** The quick actions card's right-click menu: a switch per action, then Change order…. */
export function getQuickActionsMenu(list, { scope, onChangeOrder }) {
  const switches = list.order.map((name) => {
    const option = {
      label: list.getLabel(name),
      icon: spriteIcon(list.getIcon(name)),
      switch: true,
      switchValue: !list.hidden.includes(name),
      onClick: (isShown) => (isShown ? list.show(name) : list.hide(name)),
    }
    return list.canChange(name) ? option : locked(option, scope)
  })
  return [
    { group: __('Quick actions'), options: switches },
    group('order', [
      {
        label: __('Change order…'),
        icon: 'lucide-arrow-up-down',
        onClick: onChangeOrder,
      },
    ]),
  ]
}

// the moves that stay inside the list; all of them off when the script sets the order
function getMoveGroup(list, name, scope, moves, { isAll = false } = {}) {
  const canMove = (step) =>
    isAll ? list.canMoveInOrder(name, step) : list.canMove(name, step)
  const options = moves
    .filter(([step]) => list.isOrderCode || canMove(step))
    .map(([step, label, icon]) => ({
      label,
      icon,
      onClick: () =>
        isAll ? list.moveInOrder(name, step) : list.moveBy(name, step),
    }))
  if (list.isOrderCode)
    return group(
      'move',
      options.map((option) => locked(option, scope)),
    )
  return group('move', options)
}

function getLineOption(list, name, scope) {
  const isAbove = list.isAboveLine(name)
  const option = {
    label: isAbove ? __('Move below the line') : __('Move above the line'),
    icon: isAbove ? 'lucide-arrow-down-to-line' : 'lucide-arrow-up-to-line',
    onClick: () => list.moveAcrossLine(name),
  }
  return list.canChange(name) ? option : locked(option, scope)
}

function getCollapsedOption(list, name, scope) {
  const option = {
    label: __('Starts collapsed'),
    icon: 'lucide-fold-vertical',
    switch: true,
    switchValue: Boolean(list.collapsed[name]),
    onClick: (value) => list.setCollapsed(name, value),
  }
  return list.canChange(name) ? option : locked(option, scope)
}

// Rename, Change icon…, and the reset when this layer renamed the item
function getNameGroup(list, name, { scope, onRename, onChangeIcon }) {
  if (!list.hasNames) return group('name', [])
  const options = [
    { label: __('Rename'), icon: 'lucide-pencil', onClick: onRename },
    {
      label: __('Change icon…'),
      icon: 'lucide-smile-plus',
      onClick: onChangeIcon,
    },
  ]
  if (!list.canRename(name))
    return group(
      'name',
      options.map((option) => locked(option, scope)),
    )
  if (list.isRenamed(name))
    options.push({
      label:
        scope === 'me' ? __('Reset to team name') : __('Reset name and icon'),
      icon: 'lucide-rotate-ccw',
      onClick: () => list.resetName(name),
    })
  return group('name', options)
}

// opens the Customize dialog; none without onEditFields
function getEditFieldsOption(onEditFields) {
  if (!onEditFields) return null
  return {
    label: __('Edit fields…'),
    icon: 'lucide-list',
    onClick: onEditFields,
  }
}

function getHideOption(list, name, scope) {
  if (list.items[name]?.canHide === false) return null
  const option = {
    label: __('Hide'),
    icon: 'lucide-eye-off',
    onClick: () => list.hide(name),
  }
  return list.canChange(name) ? option : locked(option, scope)
}

// off, with why on its right
function locked(option, scope) {
  return {
    ...option,
    disabled: true,
    slots: {
      suffix: () =>
        h('span', { class: 'ml-auto pl-6 text-sm text-ink-gray-5' }, [
          getLockNote(scope),
        ]),
    },
  }
}

function group(key, options) {
  return { group: key, hideLabel: true, options: options.filter(Boolean) }
}

function withoutEmpty(groups) {
  return groups.filter((item) => item.options.length)
}
