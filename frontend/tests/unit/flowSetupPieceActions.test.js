import fs from 'node:fs'
import path from 'node:path'
import { describe, expect, it } from 'vitest'

const PIECES = path.resolve(
  import.meta.dirname,
  '../../src/components/FlowSetup/pieces',
)
// Ready is the end page: it has no outline to sit concentric with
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

describe('flow setup piece actions', () => {
  it('pulls the row of every solid button 8px in from the left and bottom', () => {
    const source = fs.readFileSync(
      path.join(PIECES, 'PieceActions.vue'),
      'utf8',
    )
    expect(source).toMatch(/class="-mb-2 -ms-2 flex/)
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
