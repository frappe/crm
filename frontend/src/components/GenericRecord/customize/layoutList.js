/**
 * One list the Customize page edits, the tabs or the side panel sections:
 * every item in the page's order, those the site hides, and what changed.
 * `items` are `{ name, label, isShown, reason, canHide }` in page order;
 * `read` is the site script's list as `readLayout` reads it. A hidden item
 * keeps its place in the order, so showing it puts it back where it was.
 */
export class LayoutList {
  constructor(items, read) {
    this.items = Object.fromEntries(items.map((item) => [item.name, item]))
    this.order = items.map((item) => item.name)
    this.initialOrder = [...this.order]
    this.hidden = read.hidden.filter((name) => name in this.items)
    this.initialHidden = [...this.hidden]
    this.isOrderCode = read.isOrderCode
    this.isHiddenCode = read.isHiddenCode
    this.codeHidden = read.codeHidden
  }

  /** The items the site does not hide, in order, with `isHidden` false. */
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

  canHide(name) {
    return (
      !this.isHiddenCode &&
      !this.codeHidden.includes(name) &&
      this.items[name]?.canHide !== false
    )
  }

  /** Puts `names`, some of the items, in this order; the others keep their places. */
  move(names) {
    if (this.isOrderCode) return
    this.order = reorderSubset(this.order, names)
  }

  hide(name) {
    if (this.canHide(name) && !this.hidden.includes(name))
      this.hidden = [...this.hidden, name]
  }

  show(name) {
    if (this.canHide(name))
      this.hidden = this.hidden.filter((hidden) => hidden !== name)
  }

  get isOrderChanged() {
    return !isSameList(this.order, this.initialOrder)
  }

  get isDirty() {
    return this.isOrderChanged || !isSameSet(this.hidden, this.initialHidden)
  }

  /** What `patchLayout` takes: the full order when it changed, and the names to hide and show. */
  get changes() {
    return {
      order: this.isOrderChanged ? [...this.order] : null,
      hide: this.hidden.filter((name) => !this.initialHidden.includes(name)),
      show: this.initialHidden.filter((name) => !this.hidden.includes(name)),
    }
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

function isSameSet(a, b) {
  return a.length === b.length && a.every((item) => b.includes(item))
}
