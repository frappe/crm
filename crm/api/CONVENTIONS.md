# CRM API conventions

These rules apply to the whitelisted methods in `crm/api` and to the controller hooks that CRM calls. Follow them when you add or change a method or a hook.

## Methods

1. Give each user task one whitelisted method. That method returns everything the task needs. Keep responses lean: do not send data that only the UI uses.

2. Use plain Frappe names and real type hints. Use `Literal` for enums. Write a docstring that names the return shape. Use `GET` for reads and `POST` for writes. Mark every read `@frappe.read_only()` as well, so Flow runs it without asking the user.

3. Change a published method only by addition: new optional arguments or new response keys. To rename or remove a method, keep a thin wrapper. The method search skips the wrapper, and the wrapper logs a deprecation one time. Remove the wrapper only in a major version.

4. Give each whitelisted method a contract test. The test checks the keys and the types of the response.

## Hooks

5. When Frappe has a contract, such as `get_list(query)`, copy it word for word. When Frappe exposes the contract, delete the CRM copy.

6. Make a new hook an optional controller method with a Frappe-style name, such as `get_additional_list_data`. A list hook is a static method. A hook for one record is an instance method. Never whitelist a hook. Other apps add hooks with `extend_doctype_class`.

7. Call the hooks of an area from one module. For example, `crm/api/list_hooks.py` calls the list hooks. List all hooks in one docs table: [backend list hooks](../../frontend/src/data/SCRIPTING.md#backend-list-hooks).

## Code

8. Keep whitelisted modules thin, and put the logic in plain modules. Name a module after what it holds. When an area grows past about 500 lines, make it a package, such as `crm/api/list/`.

9. Read the data that a user sees through `frappe.get_list` or a permission-checked `qb` query, never through `get_all`. Errors name the doctype and the hook. Do not hide errors behind silent fallbacks.
