import fs from 'node:fs'
import path from 'node:path'
import { describe, expect, it } from 'vitest'

const PIECES = path.resolve(
  import.meta.dirname,
  '../../src/components/FlowSetup/pieces',
)
// Ready is the end page: it has no outline to line up with
const NO_OUTLINE = ['ReadyPiece.vue']

function getPieceFiles(dir = PIECES) {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const file = path.join(dir, entry.name)
    if (entry.isDirectory()) return getPieceFiles(file)
    return entry.name.endsWith('.vue') && !NO_OUTLINE.includes(entry.name)
      ? [file]
      : []
  })
}

function isInsidePieceActions(template, index) {
  const before = template.slice(0, index)
  const opened = before.split('<PieceActions').length - 1
  const closed = before.split('</PieceActions>').length - 1
  return opened > closed
}

// a div whose first child element is a Button: a row of buttons
function isRowOfButtons(template, tag) {
  const after = template.slice(tag.index + tag[0].length).trimStart()
  return after.startsWith('<Button')
}

describe('flow setup piece actions', () => {
  it('keeps the row of every solid button inside the content edge', () => {
    const source = fs.readFileSync(
      path.join(PIECES, 'PieceActions.vue'),
      'utf8',
    )
    expect(source).toMatch(/<div class="flex flex-wrap items-center gap-2">/)
  })

  // a button lines up by its box, not by the text inside it (owner, 2026-12-21)
  it('pulls no button or row of buttons into the outline padding on the left', () => {
    const pulled = []
    for (const file of getPieceFiles()) {
      const template = fs.readFileSync(file, 'utf8').split('<script')[0]
      for (const tag of template.matchAll(
        /<(Button|PieceActions|div)\b[^>]*>/g,
      )) {
        const pullsLeft = /class="(?:[^"]*\s)?-m[sx]-\d/.test(tag[0])
        const holdsButtons = tag[1] !== 'div' || isRowOfButtons(template, tag)
        if (pullsLeft && holdsButtons) pulled.push(path.relative(PIECES, file))
      }
    }
    expect(pulled).toEqual([])
  })

  it('puts every solid button of a piece in that row', () => {
    const loose = []
    for (const file of getPieceFiles()) {
      const template = fs.readFileSync(file, 'utf8').split('<script')[0]
      for (const match of template.matchAll(/variant="solid"/g)) {
        if (!isInsidePieceActions(template, match.index))
          loose.push(path.relative(PIECES, file))
      }
    }
    expect(loose).toEqual([])
  })
})
