/**
 * One list the Arrange page edits, the tabs, side panel sections or quick
 * actions: every item in the page's order, those hidden, which sections start
 * collapsed or are kept at the top, and what changed. `items` are `{ name,
 * label, isShown, reason, canHide, defaultHidden, canCollapse,
 * startsCollapsed, isSticky }` in page order; `read` is the layer being
 * edited, the site script's list as `readLayout` reads it or the user's own
 * layout's. `beneath` is the layer under it: the site's when the user edits
 * their own layout, else null. An item's state is the edited layer's, else
 * the one beneath's, else its default. A hidden item keeps its place in the
 * order, so showing it puts it back where it was. An item that is
 * `defaultHidden`, as a desktop's Comments tab, is hidden until a layer shows
 * it with `hidden: false`. A section with `isSticky` (true or false) can be
 * kept at the top.
 */
export class LayoutList {
  constructor(items, read, beneath = null) {
    this.items = Object.fromEntries(items.map((item) => [item.name, item]))
    this.order = items.map((item) => item.name)
    this.initialOrder = [...this.order]
    this.isOrderCode = read.isOrderCode
    this.isItemsCode = read.isItemsCode
    this.codeItems = read.codeItems
    this.layerItems = read.items
    this.beneathItems = beneath?.items || {}
    this.owner = beneath ? 'you' : 'team'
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
   * as a drag across the line between them leaves them. Others keep their state.
   */
  arrange(top, rest) {
    for (const name of top) this.setSticky(name, true)
    for (const name of rest) this.setSticky(name, false)
    this.move([...top, ...rest])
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
      this.getFlagChanges('sticky').length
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
      ],
    }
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
