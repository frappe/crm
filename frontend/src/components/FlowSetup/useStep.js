import { toast } from 'frappe-ui'
import {
  computed,
  inject,
  onBeforeMount,
  onBeforeUnmount,
  provide,
  ref,
  watch,
} from 'vue'
import { getPiece, getStoredPart } from './steps'

/*
 * The open step, for its piece and the piece's parts (inject('flowStep')).
 * A row of the review list (state.open.review) opens its step's piece on the
 * describe-first draft: `isReview`, and `review` { draft, save(pieceDraft), close() }.
 * `draft(setup, { key, drafted })` starts an editable draft (`drafted`: the review's): `isEdited` and `undo()` follow it, and
 * `rebase()` makes the current draft the one Undo goes back to (after a save,
 * or a fill from Flow). `fill(prefill)` takes Flow's fill and `path(path)` an
 * alternative Flow opened (state.open). `restore()` runs when the piece closes
 * without a save, to put the live preview back. `take(text)` gets the text typed
 * while the piece is open first, and returns true when it took it (flowSetup
 * `send`). PieceActions reads the step for
 * its Undo, Keep it as it was, Not now and skip buttons.
 */
export function useStep({ draft: start, fill, path, restore, take } = {}) {
  const setup = inject('flowSetup')
  const { state } = setup
  const key = state.open.review ?? state.open.key
  const stored = state.open.review ? getReviewPart(setup, key) : null
  const drafted = stored && getPiece(key).draft.toPiece(stored)
  const base = ref(start ? start(setup, { key, drafted }) : null)
  const draft = ref(copy(base.value))
  const saving = ref(false)
  // the draft is saved: closing the piece leaves the preview as it is
  let kept = false

  const step = {
    key,
    entry: getPiece(key),
    setup,
    state,
    preview: setup.setupPreview,
    isChange: Boolean(state.open.change),
    // saved before: a Change, or an extra reopened from Ready
    isApplied: state.steps[key] === 'done',
    status: computed(() => setup.status.data ?? {}),
    draft,
    isEdited: computed(
      () =>
        base.value !== null &&
        JSON.stringify(draft.value) !== JSON.stringify(base.value),
    ),
    saving,
    isWorking: computed(() => saving.value || state.busy),
    undo: () => (draft.value = copy(base.value)),
    rebase(value = draft.value) {
      base.value = copy(value)
      draft.value = copy(value)
    },
    keep: () => (kept = true),
    say: (kind, text) => setup.say(kind, text),
    finish,
    skip: (line = getPiece(key).say.skipped?.()) =>
      setup.skipPiece(key, line ?? undefined),
    cancel: (line) => setup.cancelChange(line),
    run,
    isReview: Boolean(stored),
    review: stored && {
      draft: drafted,
      save: (pieceDraft) => run(() => saveReview(pieceDraft)),
      close: () => setup.closeReviewRow(),
    },
  }
  provide('flowStep', step)

  /* A done save keeps the draft. Kept first: the next piece replaces this one before the call returns. */
  async function finish(options = {}) {
    const isDone = (options.status ?? 'done') === 'done'
    const wasKept = kept
    if (isDone) kept = true
    const finished = await setup.finishPiece(key, options)
    if (!finished) kept = wasKept
    return finished
  }

  /* The edited piece draft goes back to the stored draft, marked edited; no record is saved. */
  async function saveReview(pieceDraft) {
    const { part, toPart } = getPiece(key).draft
    const saved = toPart(copy(pieceDraft), stored)
    await setup.saveDraft({
      parts: Array.isArray(part) ? saved : { [part]: saved },
    })
    kept = true
    setup.closeReviewRow()
  }

  /* Runs a save: `saving` holds the buttons; a failure shows as a toast, `error` when it has no message. */
  async function run(action, error = __('Could not save. Try again.')) {
    if (saving.value) return
    saving.value = true
    try {
      return await action()
    } catch (failure) {
      toast.error(failure?.messages?.[0] || failure?.message || error)
    } finally {
      saving.value = false
    }
  }

  if (take) state.open.take = take
  follow(() => state.open?.prefill, fill)
  follow(() => state.open?.path, path)
  onBeforeUnmount(() => !kept && restore?.())
  return step
}

/* `take` gets each value the source holds, from the first frame on: once the piece's setup has run. */
function follow(source, take) {
  if (!take) return
  watch(source, (value) => value && take(value))
  onBeforeMount(() => source() && take(source()))
}

function copy(value) {
  return value == null ? value : JSON.parse(JSON.stringify(value))
}

function getReviewPart(setup, key) {
  return getStoredPart(getPiece(key), setup.draft.data?.parts)
}
