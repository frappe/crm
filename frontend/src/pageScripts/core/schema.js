/** The page script schema (crm/page_scripts/schema.json) for one view of one page kind. */
export class PageSchema {
  constructor(json, { view = 'Form', page = 'generic' } = {}) {
    this.json = json
    this.view = view
    this.page = page
    this.viewSpec = json.views[view] || { keys: {}, handlers: {} }
  }

  /** The page kind a doctype's record page is, as `pageOf` says. */
  static getPageOf(json, doctype) {
    return json.pageOf[doctype] || json.pageOf['*']
  }

  get keyNames() {
    return [
      ...Object.keys(this.viewSpec.keys),
      ...Object.keys(this.viewSpec.handlers),
    ]
  }

  get handlerNames() {
    return Object.keys(this.viewSpec.handlers)
  }

  /**
   * What `page` has in this view: `reads` and `commands`, the shared
   * `signatures`, and the `groups` this view has a command of.
   */
  get pageSpec() {
    const { reads = [], commands = [] } = this.viewSpec.page || {}
    const groups = Object.fromEntries(
      Object.entries(this.json.page.groups).filter(([group, names]) =>
        names.some((name) => commands.includes(`${group}.${name}`)),
      ),
    )
    return { ...this.json.page, reads, commands, groups }
  }

  get commands() {
    const { reads, commands } = this.pageSpec
    return [...reads, ...commands]
  }

  get commandGroups() {
    return this.pageSpec.groups
  }

  /** `'read'` or `'command'` when `page.<name>` is one of another view, such as `doc` on a list; else null. */
  getOtherViewName(name) {
    const pages = Object.values(this.json.views).map((view) => view.page || {})
    if (pages.some((page) => page.reads?.includes(name))) return 'read'
    const isCommand = pages.some((page) =>
      page.commands?.some((command) => command.split('.')[0] === name),
    )
    return isCommand ? 'command' : null
  }

  getKey(name) {
    return this.viewSpec.keys[name] || null
  }

  /** The key's settings on this page, or null when the key does not apply here. */
  getKeyOnPage(name) {
    return this.getKey(name)?.pages?.[this.page] || null
  }

  getKind(name) {
    return this.json.kinds[name] || null
  }

  getProperty(kindName, property) {
    return this.getKind(kindName)?.properties[property] || null
  }

  getPropertyNames(kindName) {
    return Object.keys(this.getKind(kindName)?.properties || {})
  }

  /** The built-in item names of a key on this page that the schema lists. */
  getBuiltinNames(key) {
    return this.getKeyOnPage(key)?.builtin || []
  }

  /** The properties a built-in item of the key takes; null when any property does. */
  getPatchable(key) {
    return this.getKeyOnPage(key)?.patchable || null
  }

  /** The key the page uses for a built-in item's name, as `copy_link` is `copyLink`. */
  getBuiltinKey(key, name) {
    return this.getKeyOnPage(key)?.builtinKeys?.[name] || name
  }

  /** Whether the key's built-in names come from the site, as a layout's sections. */
  hasDynamicNames(key) {
    return Boolean(this.getKeyOnPage(key)?.dynamic)
  }

  isPropertyOnPage(key, property) {
    const skipped = this.getKeyOnPage(key)?.skipProperties || []
    return !skipped.includes(property)
  }

  /** Whether an item with these properties adds a new item, as `addsWith` says. */
  canAdd(kindName, properties) {
    const sets = this.getKind(kindName)?.addsWith || []
    return sets.some((set) => set.every((name) => properties[name] != null))
  }

  /** The order lists (`tabs`, `header`, ...) that apply on this page. */
  getOrderLists() {
    const lists = this.getKey('order')?.lists || {}
    return Object.keys(lists).filter((list) => lists[list].includes(this.page))
  }
}
