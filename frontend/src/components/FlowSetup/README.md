# Flow-led setup

The setup chat at `/crm/setup`. CRM drives the steps; Flow explains them and fills pieces from what the user types. The server keeps each step's status (`crm/api/setup/progress.py`).

- `steps/`: one file per step. `steps/defineStep.js` says what a step declares; `steps/index.js` puts them in order and holds the header sections (`steps/sections.js`) and Ready's pills.
- `flowSetup.js`: the chat's state: transcript, open piece, statuses, Change, the preview drafts (`setupPreview`).
- `useStep.js`: what a piece gets from its step: draft, Undo, Flow's fill, save, skip, cancel, and the preview put back on close.
- `pieces/`: the piece components and their shared blocks: `PieceActions` (the button row), `PieceStatus` (loading, failed, empty line), `PieceAddRow` ("Add …"), `PieceChoices` (one-line answers), `PieceFrame` (the outline).
- `savedTranscript.js`: the chat kept in this browser. In another browser each step's lines come from its `say.asked` and `result`.
- `preview/`: the live preview. A step picks its region with `preview.scene`.

## Add a step

1. Add the step to `STEPS` in `crm/api/setup/steps.py`, with its kind (`step`, `branch` or `extra`). Mark it `optional` when it is never a to-do.
2. Add `steps/<key>.js` with `defineStep`, and put it in `PIECES` in `steps/index.js`. Declare:
   - `say.ask` (what Flow says when it opens), `say.back`, `say.change` (leave it out for no Change), `say.skipped` (the put-off line, if it can be skipped);
   - `result(status, steps)`: its result line from `get_setup_status`. The chat shows it after a reload in another browser, so it must not need anything the piece only had in memory;
   - `preview.scene`: a region in `preview/previewCamera.js` (`REGIONS`). Add `wide: true` when its preview needs more width, and `settings` for the Settings page it stands for;
   - `toFlow(preview)`: what Flow is told the open piece holds (`null`: Flow is told nothing);
   - `isDue(steps)` (optional): false keeps the step shut when its turn comes, as `describe` is on a site past Channels;
   - `draft: { part, toPiece, toPart, line }` when the describe-first draft fills the step (a part of `Parts` in `crm/api/setup/setup_draft.py`, or an array of them): `toPiece(part)` the piece's draft from the stored part, `toPart(pieceDraft, part)` the part to save, marked edited (`toEditedPart` in `steps/defineStep.js`), `line(part)` the review row's line. Add the part's fixture and an edit to `flowSetupContract.test.js`.
3. Add `pieces/<Name>Piece.vue`. Start it with `const step = useStep({ draft, fill, path, restore })`. Save with `step.run(...)` then `step.finish({ line })`. Put its buttons in one `PieceActions`: pass the solid button as `primary`, and `skip` when it can be put off. Undo, Keep it as it was and Not now come by themselves. Never draw a solid button of your own. Use `PieceStatus` for loading and failed lines, and `PieceAddRow` for "Add …".
4. If the step saves records, add its save API, its part in `crm/api/setup/overview.py`, a backend test, and a line in `skills/crm-setup/SKILL.md`.
5. Run `npx vitest run tests/unit/flowSetupContract.test.js`. It runs every step file through open, finish, reload (with and without the browser store), Change and skip, and checks the piece's button row. A step that does not pass fails CI.
6. Before you show it, open it in a browser at 1440 and 1280, dark and light, and check: concentric corners, nothing moves on hover or click, text 14px or larger, one solid button on the screen.
