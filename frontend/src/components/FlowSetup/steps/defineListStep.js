import { defineStep } from './defineStep'
import { definePiece } from '../pieceLoader'
import { LISTS } from '../pieces/lists'

/* A choice list Ready offers (lists.js), edited in ListPiece.vue. */
export function defineListStep(key, say) {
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
    // F2 draws the list itself: the status menu, or the field's dropdown on Details
    preview: { scene: 'rows' },
    toFlow: (preview) => ({ [key]: [...(preview.lists?.[key] ?? [])] }),
  })
}
