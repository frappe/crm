# Agent instructions

Frappe CRM is a Frappe app: a Python backend in `crm/` and a Vue 3 + frappe-ui frontend in `frontend/`. It runs on a Frappe bench, next to the `frappe` app, and other apps (Helpdesk, Telephony, WhatsApp, the ERPNext sync) call its methods.

## Where things live

| What | Where |
|---|---|
| Whitelisted methods (the API for the UI, agents and other apps) | `crm/api/<package>/`. Rules: [crm/api/CONVENTIONS.md](crm/api/CONVENTIONS.md) |
| DocTypes and their controllers | `crm/fcrm/doctype/<doctype>/` |
| Telephony, ERPNext, lead syncing, enrichment | `crm/integrations/`, `crm/lead_syncing/`, `crm/domain_enrichment/` |
| Data fixes for existing sites | `crm/patches/` and `crm/patches.txt` |
| Server tests | `crm/tests/` and `test_<doctype>.py` next to each DocType |
| Vue app: pages, components, stores, utils | `frontend/src/` |
| Generic list and record pages, page scripts | `frontend/src/pages/Generic*.vue`, `crm/crm_pages/`, [frontend/src/data/SCRIPTING.md](frontend/src/data/SCRIPTING.md) |
| Frontend unit tests | `frontend/tests/unit/` |
| Browser tests | `e2e/` (Playwright) |
| Skills for agents that use CRM | `skills/` |

The frontend imports `@framework/ui` from the `frappe` app (`apps/frappe/ui` on the bench). Look there and in frappe-ui for a component before you write one.

## The API: where new methods go

- Every new whitelisted method goes in a package under `crm/api/<package>/`, wherever its feature lives. Never add one to a DocType file, `crm/integrations`, `crm/utils` or a flat module in `crm/api`. The packages are `activity`, `contact`, `customize`, `dashboard`, `deal`, `home`, `integrations`, `lead`, `lists`, `me`, `record`, `search`, `settings` and `team`. When a package does not exist yet, create it with the first method that goes in. A rendering-only method goes in the package's `ui.py` and has `@ui_only` (from `crm/api/discovery.py`) right under `@frappe.whitelist(...)`, so Frappe's API search leaves it out.
- Follow [crm/api/CONVENTIONS.md](crm/api/CONVENTIONS.md): GET for reads and POST for writes, typed arguments, a return type, a docstring with one line per argument, real field names as response keys, bounded output.
- Before you add a method, look for a generic one that does the job: `crm.api.record` or `frappe.client`.
- A method that users already have keeps its path. To move or rename it, keep a `moved_to` wrapper at the old path (CONVENTIONS rule 3).

## Pre-commit check

Pre-commit checks every whitelisted method in `crm/` against these rules. CI runs the same hooks in the Linters workflow.

- Install the hooks once with `pre-commit install`. Before you push, run `pre-commit run --all-files`.
- When the agent-first API check fails, fix the method. Each error gives the rule id, the dotted path, `file:line` and the fix.
- Never add a line to `crm/api/agent_api_baseline.txt`. It lists old violations, and it only shrinks. When you fix a method from the list, delete its lines.

## Tests

- Server: `bench --site <site> run-tests --app crm --module crm.tests.test_<name>`. Give each new whitelisted method a contract test (the keys and types of its response) and an `AgentApiRules` test for its module.
- Frontend: `cd frontend && yarn test:run`. Add a unit test in `frontend/tests/unit/` when you add logic to `frontend/src/utils/`.
- Run tests as a normal user, not Administrator. Never claim a test you did not run.

## Commits and pull requests

- Target `develop`. Titles and commits use [Conventional Commits](https://www.conventionalcommits.org/): `feat:`, `fix:`, `refactor:`, `test:`, `docs:`, `ci:`, `chore:`, and `!` for a breaking change.
- One concern per pull request. Keep the diff small: no reformatting or renames in code you did not need to touch.
- The description says what changed as a user sees it, how you tested it, and the issue it closes. A UI change needs before and after screenshots.
- Do not change `[tool.bench.frappe-dependencies]` in `pyproject.toml` in a feature pull request.
- Keep Frappe's DocType boilerplate (the empty `<doctype>.js` and `test_<doctype>.py`).

## Never

- Add a whitelisted method outside `crm/api/<package>/`, or add a baseline line to make the check pass.
- Read user data with `get_all` or `ignore_permissions=True`. Use `frappe.get_list` or a permission-checked query.
- Add a field, setting or endpoint when an existing one does the job.
- Put framework logic in CRM: it belongs in Frappe or frappe-ui.
