// What a cards.js may set beyond its schema types: the checker reports these,
// and the Cards view keeps to them (utils/cards.js).

/** The field types a card's `body` may be. */
export const CARD_BODY_TYPES = [
  'Text Editor',
  'Text',
  'Small Text',
  'Long Text',
]
export const BODY_LINES = { min: 1, max: 6, default: 3 }
export const MAX_FOOTER_FIELDS = 2

/**
 * Report a cards.js `body` that is not a text field, `bodyLines` outside 1 to
 * 6, and a `footer` of more than 2 fields. `fieldTypes` maps each field the
 * rows may load to its type.
 */
export function checkCardKeys(value, fieldTypes = {}, report) {
  const type = fieldTypes[value?.body]
  if (type && !CARD_BODY_TYPES.includes(type)) {
    const message = `body must be a ${CARD_BODY_TYPES.join(', ')} field; ${value.body} is ${type}`
    report({ path: 'body', code: 'wrong_type', message })
  }
  if (typeof value?.bodyLines === 'number' && !isBodyLines(value.bodyLines)) {
    const message = `bodyLines must be a whole number from ${BODY_LINES.min} to ${BODY_LINES.max}`
    report({ path: 'bodyLines', code: 'wrong_type', message })
  }
  if (Array.isArray(value?.footer) && value.footer.length > MAX_FOOTER_FIELDS) {
    const message = `footer has at most ${MAX_FOOTER_FIELDS} fields`
    report({ path: 'footer', code: 'wrong_shape', message })
  }
}

export function isBodyLines(lines) {
  return (
    Number.isInteger(lines) &&
    lines >= BODY_LINES.min &&
    lines <= BODY_LINES.max
  )
}
