/**
 * One list the Arrange page edits, the tabs, side panel sections or quick
 * actions: every item in the page's order, those the site hides, which
 * sections start collapsed, and what changed. `items` are `{ name, label,
 * isShown, reason, canHide, defaultHidden, canCollapse, startsCollapsed }` in
 * page order; `read` is the site script's list as `readLayout` reads it. A
 * hidden item keeps its place in the order, so showing it puts it back where
 * it was. An item that is `defaultHidden`, as a desktop's Comments tab, is
 * hidden until the script shows it with `hidden: false`. While `isLocked`,
 * as while Flow works, nothing changes it by hand; `lit` names the items the
 * page lights up, those Flow just changed.
 */
export class LayoutList {
  isLocked = false
  lit = []

  constructor(items, read) {
    this.items = Object.fromEntries(items.map((item) => [item.name, item]))
    this.order = items.map((item) => item.name)
    this.initialOrder = [...this.order]
    this.isOrderCode = read.isOrderCode
    this.isItemsCode = read.isItemsCode
    this.codeItems = read.codeItems
    this.hidden = items
      .filter((item) => isHiddenIn(read, item))
      .map((item) => item.name)
    this.initialHidden = [...this.hidden]
    this.collapsed = Object.fromEntries(
      items
        .filter((item) => item.canCollapse)
        .map((item) => [
          item.name,
          read.items[item.name]?.collapsed ?? Boolean(item.startsCollapsed),
        ]),
    )
    this.initialCollapsed = { ...this.collapsed }
  }

  /** The items the site does not hide, in order. */
  get placed() {
    return this.order
      .filter((name) => !this.hidden.includes(name))
      .map((name) => this.items[name])
  }

  /** The items the site hides, in order. */
  get hiddenItems() {
    return this.order
      .filter((name) => this.hidden.includes(name))
      .map((name) => this.items[name])
  }

  /**
   * Whether an item shows only sometimes and not on this record. One the site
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
    const placed = this.placed.map((item) => item.name)
    const index = placed.indexOf(name) + step
    return !this.isOrderCode && index >= 0 && index < placed.length
  }

  /** Puts `names`, some of the items, in this order; the others keep their places. */
  move(names) {
    if (this.isOrderCode || this.isLocked) return
    this.order = reorderSubset(this.order, names)
  }

  /** Swaps an item with the shown item before (`step` -1) or after (1) it. */
  moveBy(name, step) {
    if (!this.canMove(name, step)) return
    const placed = this.placed.map((item) => item.name)
    const other = placed[placed.indexOf(name) + step]
    this.move(step < 0 ? [name, other] : [other, name])
  }

  hide(name) {
    if (!this.isLocked && this.canChange(name) && !this.hidden.includes(name))
      this.hidden = [...this.hidden, name]
  }

  show(name) {
    if (!this.isLocked && this.canChange(name))
      this.hidden = this.hidden.filter((hidden) => hidden !== name)
  }

  setCollapsed(name, isCollapsed) {
    if (!this.isLocked && this.canChange(name) && name in this.collapsed)
      this.collapsed = { ...this.collapsed, [name]: isCollapsed }
  }

  get isOrderChanged() {
    return !isSameList(this.order, this.initialOrder)
  }

  /** How many changes there are: the order counts once. */
  get changeCount() {
    return (
      Number(this.isOrderChanged) +
      this.getHiddenChanges().length +
      this.getCollapsedChanges().length
    )
  }

  get isDirty() {
    return this.changeCount > 0
  }

  /**
   * What `patchLayout` takes: the full order when it changed, and the
   * `hidden` and `collapsed` to set, a null value dropping the key so the
   * item is back to its default.
   */
  get changes() {
    return {
      order: this.isOrderChanged ? [...this.order] : null,
      set: [...this.getHiddenChanges(), ...this.getCollapsedChanges()],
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
        const isDefault = isHidden === Boolean(this.items[name].defaultHidden)
        return { name, key: 'hidden', value: isDefault ? null : isHidden }
      })
  }

  getCollapsedChanges() {
    return Object.keys(this.collapsed)
      .filter((name) => this.collapsed[name] !== this.initialCollapsed[name])
      .map((name) => ({
        name,
        key: 'collapsed',
        value: this.collapsed[name],
      }))
  }
}

/** `order` with the names of `subset` put in the order `subset` gives, each in a slot one of them held. */
export function reorderSubset(order, subset) {
  const names = new Set(subset)
  let next = 0
  return order.map((name) => (names.has(name) ? subset[next++] : name))
}

function isHiddenIn(read, item) {
  const hidden = read.items[item.name]?.hidden
  return hidden ?? Boolean(item.defaultHidden)
}

function isSameList(a, b) {
  return a.length === b.length && a.every((item, index) => item === b[index])
}
