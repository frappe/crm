/*
 * One setup step, declared in its own file under steps/. What a step declares:
 * - key: the step the server stores (crm/api/setup/steps.py); section: its header step
 * - kind: 'step' (asked in turn), 'branch' (opens when Channels picks it), 'extra'
 *   (offered by Ready as a pill; opens like a Change) or 'end' (Ready)
 * - piece: definePiece(() => import(...), { height }), the component the chat opens
 * - say: ask(status) the lines Flow says when it opens; asked(status) the question as the
 *   history shows it, when the piece asks it itself; back() after a Change elsewhere;
 *   change() when Change reopens it (leave out: no Change); skipped() its put-off line
 * - result(status, steps): its result line, from saved data, for its row after a reload
 * - preview: { scene, wide, settings }: the camera's region (or a function of the
 *   steps), whether the window reaches into the chat, and the Settings page it stands for
 * - toFlow(preview): what Flow is told the open piece holds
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

/* Its result line: what it saved, or the put-off line for a skipped step. */
export function getResultLine(step, status, steps) {
  if (steps[step.key] === 'skipped') return step.say.skipped?.() ?? ''
  return step.result(status, steps)
}
