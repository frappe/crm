# crm/api

Every whitelisted method in CRM lives here, in a domain package: `crm/api/<package>/`. The full rules are in [CONVENTIONS.md](CONVENTIONS.md).

When you add or change a method:

1. Put it in the package of its feature (`activity`, `contact`, `customize`, `dashboard`, `deal`, `home`, `integrations`, `lead`, `lists`, `me`, `record`, `search`, `settings`, `team`; create the package if it does not exist yet). A rendering-only method goes in the package's `ui.py` and has `@ui_only` (`crm/api/discovery.py`) right under `@frappe.whitelist(...)`, so Frappe's API search leaves it out.
2. Use `@frappe.whitelist(methods=["GET"])` for a read and `methods=["POST"]` for a write. A read whose arguments do not fit a query string takes `["GET", "POST"]` with `@frappe.read_only()`.
3. Type every argument (no JSON text such as `str | dict`) and the return value. Write a docstring: a first line under 80 characters, then one `<argument>: ` line per argument.
4. Return real field names as keys and bounded output. Add a contract test and list the method in its module's `AgentApiRules` test.
5. To move or rename a method that a release already has, keep a `moved_to` wrapper at the old path (`crm/api/deprecation.py`) and a `DeprecatedPathRules` test.

Check: `pre-commit run --all-files`, or `python crm/api/checks/agent_api.py` from the app root. Fix the method. Never add a line to `agent_api_baseline.txt`; delete the lines of a method you fix.
