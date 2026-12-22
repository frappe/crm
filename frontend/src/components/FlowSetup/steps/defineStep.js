/*
 * One setup step, declared in its own file under steps/. What a step declares:
 * - key: the step the server stores (crm/api/setup/steps.py); section: its header step
 * - kind: 'step' (asked in turn), 'branch' (opens when Channels picks it), 'extra'
 *   (offered by Ready as a pill; opens like a Change) or 'end' (Ready, and Review: the
 *   describe-first path's draft; an end page keeps no status)
 * - piece: definePiece(() => import(...), { height }), the component the chat opens
 * - say: ask(status) the lines Flow says when it opens; asked(status) the question as the
 *   history shows it, when the piece asks it itself; back() after a Change elsewhere;
 *   change() when Change reopens it (leave out: no Change); skipped() its put-off line
 * - result(status, steps): its result line, from saved data, for its row after a reload
 * - preview: { scene, wide, settings }: the camera's region (or a function of the
 *   steps), whether the window reaches into the chat, and the Settings page it stands for
 * - toFlow(preview): what Flow is told the open piece holds; null tells Flow nothing
 * - isDue(steps, { completed }): false keeps it shut when its turn comes (getNextPieceKey); leave out: always due
 * - savedLines(draft): its lines from the stored describe-first draft ([{ kind, text }]), drawn after
 *   a reload with no kept lines, while it is open too
 * - frame: false when the piece draws its own PieceFrame, to put something under it
 * - draft: { part, toPiece, toPart, line }, for a step the describe-first draft fills
 *   (crm/api/setup/setup_draft.py `Parts`): `part` the stored part's name, or an array of
 *   names; toPiece(part) the piece's draft from the stored part ({ values, guesses, edited },
 *   or those by name for an array); toPart(pieceDraft, part) the part(s) to save from an
 *   edited piece draft (toEditedPart); line(part) the review row's one line, beside its
 *   label() and icon (a lucide class)
 * - label, short, todo: its name in the chat, in the Leads summary and in Still to do
 */
export function defineStep(step) {
  const say = { asked: step.say.ask, ...step.say }
  return { kind: 'step', toFlow: () => ({}), ...step, say }
}

/* The step's scene for the steps' statuses now. */
export function getScene(step, steps) {
  const { scene } = step.preview
  return typeof scene === 'function' ? scene(steps) : scene
}

/*
 * A part saved from its piece: edited, and a guess stays only on a value left as Flow
 * drafted it. An empty value the part never had stays unset: "" would clear it on apply.
 */
export function toEditedPart(part, edited) {
  const drafted = part?.values ?? {}
  const values = Object.fromEntries(
    Object.entries(edited).filter(
      ([key, value]) => (value ?? '') !== '' || key in drafted,
    ),
  )
  const guesses = (part?.guesses ?? []).filter(
    (key) => JSON.stringify(drafted[key]) === JSON.stringify(values[key]),
  )
  return { values, guesses, edited: true }
}

/* Its result line: what it saved, or the put-off line for a skipped step. */
export function getResultLine(step, status, steps) {
  if (steps[step.key] === 'skipped') return step.say.skipped?.() ?? ''
  return step.result(status, steps)
}
