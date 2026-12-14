# CRM API conventions

These rules apply to the whitelisted methods in `crm/api` and to the controller hooks that CRM calls. Follow them when you add or change a method or a hook.

## Methods

1. Give each user task one whitelisted method. That method returns everything the task needs. Keep responses lean: do not send data that only the UI uses. A method that only CRM's own UI calls goes in its package's `ui.py`, with `@ui_only` from `crm/api/discovery.py` right under `@frappe.whitelist(...)`. Frappe's API search (`find_apis`) leaves it out, so agents find only real tasks (Frappe with frappe/frappe#49457; on an older Frappe the mark does nothing). `describe_api` still describes it, and calls work as before.

2. Use plain Frappe names and real type hints. Use `Literal` for enums. Write a docstring that names the return shape. Use `GET` for reads and `POST` for writes.

3. Change a published method only by addition: new optional arguments or new response keys. To rename, move or remove a method, keep a thin wrapper at the old path: `@frappe.whitelist(...)` with the old HTTP methods, then `@moved_to(new_method)` from `crm/api/deprecation.py`. The wrapper keeps the old signature, and its body adapts old arguments and calls the new method. The helper copies `read_only`, sets `replaced_by` so that the method search skips the wrapper, and logs a deprecation once per site and process. Cover the old module with a `DeprecatedPathRules` test. Remove the wrapper only in a major version.

4. Give each whitelisted method a contract test. The test checks the keys and the types of the response.

## Hooks

5. When Frappe has a contract, such as `get_list(query)`, copy it word for word. When Frappe exposes the contract, delete the CRM copy.

6. Make a new hook an optional controller method with a Frappe-style name, such as `get_additional_list_data`. A list hook is a static method. A hook for one record is an instance method. Never whitelist a hook. Other apps add hooks with `extend_doctype_class`.

7. Call the hooks of an area from one module. For example, `crm/api/lists/hooks.py` calls the list hooks. List all hooks in one docs table: [backend list hooks](../../frontend/src/data/SCRIPTING.md#backend-list-hooks).

## Code

8. Keep whitelisted modules thin, and put the logic in plain modules. Name a module after what it holds. When an area grows past about 500 lines, make it a package, such as `crm/api/lists/`.

9. Read the data that a user sees through `frappe.get_list` or a permission-checked `qb` query, never through `get_all`. Errors name the doctype and the hook. Do not hide errors behind silent fallbacks.

## Checked automatically

A pre-commit hook, `crm/api/checks/agent_api.py`, checks every whitelisted method in every Python file under `crm/`, except tests and patches. CI runs it in the Linters workflow. It reads the source and needs no site: `python crm/api/checks/agent_api.py`. Each error gives the rule id, the dotted path, `file:line` and the fix.

| Rule id | The method or module must |
|---|---|
| `http-methods` | Set `methods=` to `["GET"]` or `["POST"]`. `["GET", "POST"]` needs `@frappe.read_only()`: a read whose arguments do not fit a query string. |
| `get-writes` | Not write in a GET method: no `insert`, `save`, `delete`, `delete_doc`, `set_value`, `set_single_value`, `db_set` or `rename_doc` call. A cache write is allowed. This is a heuristic. |
| `typed-args` | Give every argument a type hint, and take no JSON text such as `str \| dict`. |
| `return-type` | Have a return type hint. |
| `docstring` | Have a docstring with a first line under 80 characters and one `<argument>: ` line per argument. |
| `location` | Live in a `crm/api/<package>/` package, wherever its feature lives: not in a DocType file, `crm/integrations`, `crm/utils` or a flat module in `crm/api`. The error names the package when the path tells it. Paths that outside callers use (webhooks, guest pages, email links) are listed in `OUTSIDE_CALLED` in the checker. Methods on a DocType class are not checked. |
| `ui-only` | Have `@ui_only` when it is in a `ui.py` module, and not have it anywhere else. |
| `module-name` | Not have a module under `crm/api` with the name of a builtin, such as `list`. |

A `moved_to` wrapper (rule 3) is checked only for an explicit `methods=`. The old violations on develop are in `crm/api/agent_api_baseline.txt`. Never add a line to it: fix the method. When you fix a method or move it into a package, delete its lines. The check fails on a line that no longer applies. A baseline line covers its whole rule for that method, so review still checks changes to a listed method. Response contracts (rule 4) are not checked here: the `AgentApiRules` and `DeprecatedPathRules` tests and review cover them.
