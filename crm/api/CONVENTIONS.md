# CRM API conventions

These rules apply to the whitelisted methods in `crm/api` and to the controller hooks that CRM calls. Follow them when you add or change a method or a hook.

## Methods

1. Give each user task one whitelisted method. That method returns everything the task needs. Keep responses lean: do not send data that only the UI uses.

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
