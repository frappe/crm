import { defineStep } from './defineStep'
import { definePiece } from '../pieceLoader'
import { LISTS } from '../pieces/lists'

/*
 * A choice list Ready offers (lists.js), edited in ListPiece.vue. `preview` is
 * its record scene: the record's status menu, or a Details field, held open on the draft.
 * `draft`: the describe-first draft's declaration (defineStep), for a list it fills.
 */
export function defineListStep(key, say, preview, draft) {
  const list = LISTS[key]
  return defineStep({
    key,
    kind: 'extra',
    section: 'lists',
    label: list.label,
    piece: definePiece(() => import('../pieces/ListPiece.vue'), {
      height: 330,
    }),
    say,
    result: (status) => list.count(status[key]?.length ?? 0),
    preview,
    toFlow: (preview) => ({
      [key]: (preview.lists?.[key] ?? [])
        .filter((row) => !row.closed)
        .map((row) => row.label),
    }),
    draft,
  })
}
