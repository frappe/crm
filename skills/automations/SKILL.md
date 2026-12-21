---
name: automations
description: Create or change a Frappe CRM workflow automation when the site has Automation Flow. Use for triggers, conditions, waits, branches and automated actions on CRM documents. Also for CRM's Create with Flow dialog.
---

# CRM workflow automations

A workflow automation is an `Automation Flow`. It watches a document event and runs ordered steps. The actions installed on a site are dynamic: discover them instead of inventing action names or parameters.

## Steps

1. **Identify the document and trigger.** Use the exact DocType, such as `CRM Lead` or `CRM Deal`. Ask one short question when the event or desired outcome is ambiguous.
2. **Check for an existing flow.** Read `Automation Flow` rows by title and document type before creating one. If one already does the job, tell the user and change it only when they asked to.
3. **Read capabilities.** Call `frappe.automation_engine.api.get_automation_capabilities` with `doctype` and, once known, `trigger_type`. Use only the returned triggers, fields, relationships, custom events and actions. Read capabilities again for the DocType of a relationship target when an action operates on it.
4. **Build the whole flow.** For an edit, first call `frappe.client.get` with doctype `Automation Flow` and its name, then preserve everything the request does not change. For a new flow use `enabled: 0`, `filters: "[]"`, `relationships: "[]"`, `revalidate_on_run: 0`, `stop_on_error: 1` and an `actions` list. Do not set `run_as` or `automation_user` unless the user asks; the server applies the permitted execution identity.
5. **Validate every action.** For each Action step call `frappe.automation_engine.api.validate_action_params` with its `action_type`, target DocType, JSON `params` and the flow's `trigger_type`. Fix every returned error. Wait, WaitForEvent and If are checked when the flow is saved.
6. **Save through the document API.** Create with `frappe.client.insert` and `{"doc": <whole flow>}`. Change with `frappe.client.save` and the whole document returned by `frappe.client.get`. The user approves the write. Never use `execute`, `ignore_permissions` or direct database writes.
7. **Answer briefly.** Give the title and say that a new flow is disabled and ready to review. Do not print the raw document.

## Flow shape

- Trigger fields belong on the flow: `trigger_type`; `trigger_field`, `from_value`, `to_value` for Field Value Changed; `date_field`, `date_offset`, `date_direction` for Date Based; `cron_expression` for Scheduled; `custom_event` for Custom Event.
- `filters` is a JSON list of field filters. `condition` is an optional Python expression with `doc`. Match fields and the expression must both be true.
- Each action row has `doctype: "Automation Action"`, a unique short `step_key`, `step_type`, `target: "trigger"` unless another alias is intended, and `params` as JSON text or an object.
- An Action row also has an `action_type` returned by capabilities.
- A Wait row has `step_type: "Wait"` and `params: {"value": <positive number>, "unit": "Seconds|Minutes|Hours|Days"}`.
- A WaitForEvent row has `step_type: "WaitForEvent"` and the event parameters offered by the site.
- An If row has `step_type: "If"` and `step_condition`. Rows inside it use `parent_step` equal to the If row's one-based position and `branch: "If"` or `"Else"`. A parent must appear before its children.
- An action that returns a record may set `output_alias`; later steps can use that alias as `target`.

## Safety and traps

- **New means disabled.** Create every new flow with `enabled: 0`, even when the user asks for an active automation. After creation, explain that enabling it is a separate reviewed change. Enable an existing reviewed flow only on an explicit request.
- **Do not guess schemas.** Labels are not action types, and required parameters vary by installed apps and permissions. Use capabilities and `validate_action_params`.
- **Do not silently broaden a trigger.** When the user names a status, source, owner or other constraint, put it in `filters`, the field-change values or an If step as appropriate.
- **Keep side effects visible.** Say when a flow sends customer messages, creates documents, changes ownership or waits before another action.
- **From CRM's Create with Flow dialog.** Create the flow after validation; the dialog shows the write for approval and opens the saved disabled flow when the call succeeds.
