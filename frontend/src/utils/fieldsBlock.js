import { mergePanelSections } from '@/utils/pageExtensions'

/**
 * The side panel's field sections (the Side Panel layout's) move, hide and
 * stay at the top as one block, the panel section named FIELDS_BLOCK. The
 * order of the sections in the block is the Side Panel layout's. A layout
 * that names single field sections, as page scripts and personal layouts
 * saved before the block, still draws: the block takes the place of the
 * first field section its order names, and a single section's `hidden` and
 * `sticky` are left out, as the block's own are what count.
 */
export const FIELDS_BLOCK = 'fields'

/**
 * A script's merged panel section items and order (`panelSectionOrder`)
 * with the block applied to the field sections `fieldNames`, in layout
 * order: `{ items, order }`, as mergePanelSections and orderByName take them.
 */
export function applyFieldsBlock(items = [], order = [], fieldNames = []) {
  const block = items.find((item) => item?.name === FIELDS_BLOCK)
  const others = items.filter((item) => item?.name !== FIELDS_BLOCK)
  if (!fieldNames.length) return { items: others, order: order || [] }
  const names = new Set(fieldNames)
  const blockKeys = getBlockKeys(block)
  const kept = others.map((item) =>
    names.has(item?.name) ? { ...withoutLayoutKeys(item), ...blockKeys } : item,
  )
  const unnamed = fieldNames.filter(
    (name) => !others.some((item) => item?.name === name),
  )
  const added = Object.keys(blockKeys).length
    ? unnamed.map((name) => ({ name, ...blockKeys }))
    : []
  return {
    // an item left with its name only changes nothing
    items: [...kept, ...added].filter(
      (item) => !item || Object.keys(item).length > 1,
    ),
    order: getBlockOrder(order || [], fieldNames),
  }
}

/**
 * Field sections `sections` with a record's script panel section items
 * applied as the record page's side panel applies them (applyFieldsBlock,
 * then mergePanelSections), for a panel that has its own layout: the
 * scripts show, hide or collapse its sections. The record page's Fields
 * block item (its Arrange page) and items for other sections are left out;
 * an item that draws its own section (a component, a linked list, a
 * render) only shows or hides the layout's.
 */
export function applyScriptToFieldSections(sections = [], items = []) {
  const names = sections.map((section) => section.name)
  const ownItems = (items || []).filter((item) => item?.name !== FIELDS_BLOCK)
  const fieldItems = applyFieldsBlock(ownItems, [], names)
    .items.filter((item) => names.includes(item?.name))
    .map((item) =>
      item.component || item.linkedList ? getShowKeys(item) : item,
    )
  return mergePanelSections(sections, fieldItems)
}

/**
 * `order` with the block in place: its field sections, in layout order,
 * where FIELDS_BLOCK or the first field section is named; the other field
 * section names go. An order that names neither leaves the sections where
 * the panel has them.
 */
export function getBlockOrder(order, fieldNames) {
  const names = new Set(fieldNames)
  const result = []
  let isPlaced = false
  for (const name of order) {
    if (name !== FIELDS_BLOCK && !names.has(name)) result.push(name)
    else if (!isPlaced) {
      result.push(...fieldNames)
      isPlaced = true
    }
  }
  return result
}

// what the block item gives each of its sections: whether it shows (a
// `hidden` the page script layer turned into a `condition`) and stays at top
function getBlockKeys(block) {
  if (!block) return {}
  const keys = {}
  if (block.condition !== undefined) keys.condition = block.condition
  if (block.sticky != null) keys.sticky = block.sticky
  return keys
}

// a single field section's own hide and keep-at-top no longer count; one
// that draws the section itself (a component or a linked list) keeps them
function withoutLayoutKeys(item) {
  if (item.component || item.linkedList || item.render) return item
  const kept = { ...item }
  if (typeof kept.condition === 'boolean') delete kept.condition
  delete kept.sticky
  return kept
}

// whether an item that draws its own section shows: the layout draws it instead
function getShowKeys({ name, condition, shown }) {
  const keys = { name }
  if (condition !== undefined) keys.condition = condition
  if (shown !== undefined) keys.shown = shown
  return keys
}
