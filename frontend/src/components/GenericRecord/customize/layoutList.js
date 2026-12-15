/**
 * One list the Arrange page edits, the tabs, side panel sections or quick
 * actions: every item in the page's order, those hidden, which sections start
 * collapsed or are kept at the top, the tabs' and quick actions' names and
 * icons, and what changed. `items` are `{ name, label, icon, isShown,
 * reason, canHide, defaultHidden, canCollapse, startsCollapsed, isSticky }`
 * in page order; `read` is the layer being edited, the site script's list as
 * `readLayout` reads it or the user's own layout's. `beneath` is the layer
 * under it: the site's when the user edits their own layout, else null. An
 * item's state is the edited layer's, else the one beneath's, else its
 * default. A hidden item keeps its place in the order, so showing it puts it
 * back where it was. An item that is `defaultHidden`, as a desktop's
 * Comments tab, is hidden until a layer shows it with `hidden: false`. A
 * section with `isSticky` (true or false) can be kept at the top.
 * `hasNames` lists take a `label` and `icon`; `bases` are `{ name: { label,
 * icon } }` of the items the edited layer renames, as the page draws them
 * without it: the team's name in "For me", the default one for everyone.
 */
export class LayoutList {
  constructor(
    items,
    read,
    beneath = null,
    { bases = {}, hasNames = false } = {},
  ) {
    this.items = Object.fromEntries(items.map((item) => [item.name, item]))
    this.order = items.map((item) => item.name)
    this.initialOrder = [...this.order]
    this.isOrderCode = read.isOrderCode
    this.isItemsCode = read.isItemsCode
    this.codeItems = read.codeItems
    this.definedItems = read.definedItems || []
    this.layerItems = read.items
    this.beneathItems = beneath?.items || {}
    this.owner = beneath ? 'you' : 'team'
    this.hasNames = hasNames
    this.bases = Object.fromEntries(
      items.map((item) => [
        item.name,
        bases[item.name] || { label: item.label, icon: item.icon },
      ]),
    )
    this.names = Object.fromEntries(
      items.map((item) => [item.name, { label: item.label, icon: item.icon }]),
    )
    this.initialNames = copyNames(this.names)
    this.hidden = items
      .filter(
        (item) => this.getValue(item.name, 'hidden') ?? item.defaultHidden,
      )
      .map((item) => item.name)
    this.initialHidden = [...this.hidden]
    this.collapsed = this.getFlags(
      items.filter((item) => item.canCollapse),
      'collapsed',
      (item) => item.startsCollapsed,
    )
    this.sticky = this.getFlags(
      items.filter((item) => item.isSticky !== undefined),
      'sticky',
      (item) => item.isSticky,
    )
    this.initialFlags = {
      collapsed: { ...this.collapsed },
      sticky: { ...this.sticky },
    }
  }

  /**
   * The page drew its items again, as after a Customize dialog saved the side
   * panel: an item already listed takes its new details (a Fields block's
   * sections and counts), and its place, name and flags stay as arranged.
   */
  refreshItems(items) {
    for (const item of items)
      if (this.items[item.name]) this.items[item.name] = item
  }

  /** An item's `key` as the edited layer, else the one beneath, sets it; undefined when neither does. */
  getValue(name, key) {
    return this.layerItems[name]?.[key] ?? this.beneathItems[name]?.[key]
  }

  getFlags(items, key, getDefault) {
    return Object.fromEntries(
      items.map((item) => [
        item.name,
        Boolean(this.getValue(item.name, key) ?? getDefault(item)),
      ]),
    )
  }

  /** The items not hidden, in order. */
  get placed() {
    return this.order
      .filter((name) => !this.hidden.includes(name))
      .map((name) => this.items[name])
  }

  /** The hidden items, in order. */
  get hiddenItems() {
    return this.order
      .filter((name) => this.hidden.includes(name))
      .map((name) => this.items[name])
  }

  /**
   * Whether an item shows only sometimes and not on this record. One a layer
   * hid counts as shown: hiding it is why the page left it out.
   */
  isConditional(name) {
    return !this.items[name].isShown && !this.initialHidden.includes(name)
  }

  /** The name the item has now, renamed or not. */
  getLabel(name) {
    return this.names[name]?.label ?? this.items[name]?.label
  }

  getIcon(name) {
    return this.names[name]?.icon ?? this.items[name]?.icon
  }

  /** The name and icon the item has without this layer's: the team's in "For me". */
  getBase(name) {
    return this.bases[name]
  }

  /** Whether the item can be renamed here: a tab or quick action this layer does not define or set in code. */
  canRename(name) {
    return (
      this.hasNames &&
      name in this.names &&
      !this.isItemsCode &&
      !this.codeItems.includes(name) &&
      !this.definedItems.includes(name)
    )
  }

  /** Whether this layer, saved or not, gives the item another name or icon. */
  isRenamed(name) {
    const base = this.bases[name]
    const now = this.names[name]
    return Boolean(
      base && now && (now.label !== base.label || now.icon !== base.icon),
    )
  }

  /** Renames the item; an empty name is the one beneath again. */
  rename(name, label) {
    if (!this.canRename(name)) return
    const text = (label || '').trim()
    this.setName(name, { label: text || this.bases[name].label })
  }

  setIcon(name, icon) {
    if (this.canRename(name) && icon) this.setName(name, { icon })
  }

  /** Back to the name and icon beneath: the team's in "For me", the default one for everyone. */
  resetName(name) {
    if (this.canRename(name)) this.setName(name, { ...this.bases[name] })
  }

  setName(name, values) {
    this.names = { ...this.names, [name]: { ...this.names[name], ...values } }
  }

  /** Whether the item's `hidden` and `collapsed` can change here. */
  canChange(name) {
    return (
      !this.isItemsCode &&
      !this.codeItems.includes(name) &&
      this.items[name]?.canHide !== false
    )
  }

  canMove(name, step) {
    const placed = this.getRow(name)
    const index = placed.indexOf(name) + step
    return !this.isOrderCode && index >= 0 && index < placed.length
  }

  /** Puts `names`, some of the items, in this order; the others keep their places. */
  move(names) {
    if (this.isOrderCode) return
    this.order = reorderSubset(this.order, names)
  }

  /** Whether the item can move a place among all the items, hidden ones too, as in the quick actions' list. */
  canMoveInOrder(name, step) {
    const index = this.order.indexOf(name) + step
    return !this.isOrderCode && index >= 0 && index < this.order.length
  }

  /** Swaps an item with the one before (`step` -1) or after (1) it among all the items. */
  moveInOrder(name, step) {
    if (!this.canMoveInOrder(name, step)) return
    const other = this.order[this.order.indexOf(name) + step]
    this.move(step < 0 ? [name, other] : [other, name])
  }

  /** Swaps an item with the shown item before (`step` -1) or after (1) it in its group. */
  moveBy(name, step) {
    if (!this.canMove(name, step)) return
    const placed = this.getRow(name)
    const other = placed[placed.indexOf(name) + step]
    this.move(step < 0 ? [name, other] : [other, name])
  }

  // the shown names an item moves among: a section among those kept at the top, or not, as it is
  getRow(name) {
    return this.placed
      .filter(
        (item) =>
          !(name in this.sticky) ||
          this.sticky[item.name] === this.sticky[name],
      )
      .map((item) => item.name)
  }

  hide(name) {
    if (this.canChange(name) && !this.hidden.includes(name))
      this.hidden = [...this.hidden, name]
  }

  show(name) {
    if (this.canChange(name))
      this.hidden = this.hidden.filter((hidden) => hidden !== name)
  }

  /**
   * Who hid a hidden item, for its note: 'you' (this user's own layout),
   * 'team' (the site's layout) or 'default' (off by default); null when it
   * shows. A change not saved yet is the edited layer's.
   */
  getHiddenBy(name) {
    if (!this.hidden.includes(name)) return null
    const isLayer =
      !this.initialHidden.includes(name) ||
      this.layerItems[name]?.hidden === true
    if (isLayer) return this.owner
    return this.beneathItems[name]?.hidden === true ? 'team' : 'default'
  }

  setCollapsed(name, isCollapsed) {
    if (this.canChange(name) && name in this.collapsed)
      this.collapsed = { ...this.collapsed, [name]: isCollapsed }
  }

  setSticky(name, isSticky) {
    if (this.canChange(name) && name in this.sticky)
      this.sticky = { ...this.sticky, [name]: isSticky }
  }

  /** The shown items kept at the top (`isSticky`) or not, in order. */
  getPlacedBySticky(isSticky) {
    return this.placed.filter(
      (item) => Boolean(this.sticky[item.name]) === isSticky,
    )
  }

  /**
   * Puts the `top` names, kept at the top, before the `rest`, not kept there,
   * as a drag across the line between them leaves them; the `hidden` names,
   * dragged under the Hidden line, hide and keep their places in the order.
   * Others keep their state.
   */
  arrange(top, rest, hidden = []) {
    for (const name of [...top, ...rest]) this.show(name)
    for (const name of top) this.setSticky(name, true)
    for (const name of rest) this.setSticky(name, false)
    for (const name of hidden) this.hide(name)
    this.move([...top, ...rest].filter((name) => !this.hidden.includes(name)))
  }

  /** Whether the item is kept at the top, above the line. */
  isAboveLine(name) {
    return Boolean(this.sticky[name])
  }

  /** Moves a shown section across the line: last above it, or first below it. */
  moveAcrossLine(name) {
    if (!(name in this.sticky) || !this.canChange(name)) return
    const top = this.getPlacedBySticky(true).map((item) => item.name)
    const rest = this.getPlacedBySticky(false).map((item) => item.name)
    if (this.sticky[name])
      this.arrange(
        top.filter((other) => other !== name),
        [name, ...rest],
      )
    else
      this.arrange(
        [...top, name],
        rest.filter((other) => other !== name),
      )
  }

  get isOrderChanged() {
    return !isSameList(this.order, this.initialOrder)
  }

  /** How many changes there are: the order counts once. */
  get changeCount() {
    return (
      Number(this.isOrderChanged) +
      this.getHiddenChanges().length +
      this.getFlagChanges('collapsed').length +
      this.getFlagChanges('sticky').length +
      this.getNameChanges().length
    )
  }

  get isDirty() {
    return this.changeCount > 0
  }

  /**
   * What `patchLayout` takes: the full order when it changed, and the
   * `hidden`, `collapsed` and `sticky` to set, a null `hidden` dropping the
   * key so the item is back to what the layer beneath gives it.
   */
  get changes() {
    return {
      order: this.isOrderChanged ? [...this.order] : null,
      set: [
        ...this.getHiddenChanges(),
        ...this.getFlagChanges('collapsed'),
        ...this.getFlagChanges('sticky'),
        ...this.getNameChanges(),
      ],
    }
  }

  /** The changed `label` and `icon` values; one back to the name beneath drops its key. */
  getNameChanges() {
    return Object.keys(this.names).flatMap((name) =>
      ['label', 'icon']
        .filter((key) => this.names[name][key] !== this.initialNames[name][key])
        .map((key) => {
          const value = this.names[name][key]
          const isBase = value === this.bases[name][key]
          return { name, key, value: isBase ? null : value }
        }),
    )
  }

  getHiddenChanges() {
    return this.order
      .filter(
        (name) =>
          this.hidden.includes(name) !== this.initialHidden.includes(name),
      )
      .map((name) => {
        const isHidden = this.hidden.includes(name)
        const base =
          this.beneathItems[name]?.hidden ?? this.items[name].defaultHidden
        const value = isHidden === Boolean(base) ? null : isHidden
        return { name, key: 'hidden', value }
      })
  }

  /** The changed `collapsed` or `sticky` (`key`) values. */
  getFlagChanges(key) {
    const flags = this[key]
    const initial = this.initialFlags[key]
    return Object.keys(flags)
      .filter((name) => flags[name] !== initial[name])
      .map((name) => ({ name, key, value: flags[name] }))
  }
}

/** `order` with the names of `subset` put in the order `subset` gives, each in a slot one of them held. */
export function reorderSubset(order, subset) {
  const names = new Set(subset)
  let next = 0
  return order.map((name) => (names.has(name) ? subset[next++] : name))
}

function isSameList(a, b) {
  return a.length === b.length && a.every((item, index) => item === b[index])
}

function copyNames(names) {
  return Object.fromEntries(
    Object.entries(names).map(([name, values]) => [name, { ...values }]),
  )
}
