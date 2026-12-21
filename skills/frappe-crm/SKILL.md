---
name: frappe-crm
description: Work with Frappe CRM sales data and the sales team (agents, reps). Use for leads, deals, contacts, organizations, pipeline, revenue, follow-ups, notes, tasks, owners and team performance, when the site runs the CRM app.
---

# Frappe CRM

CRM tracks sales in two documents. A `CRM Lead` is a prospect that is not yet qualified. A `CRM Deal` is a qualified opportunity, usually made by converting a lead. Each user sees the leads and deals that their roles and the sales hierarchy allow.

## 1. Data model

- `CRM Lead`: a person (`first_name` is required) and an `organization` name as text. Also `email`, `mobile_no`, `status`, `lead_owner`, `source`, and `converted` (1 after conversion).
- `CRM Deal`: `organization` links to a `CRM Organization`. The `contacts` table links `Contact` records, with one marked `is_primary`. Also `status`, `deal_owner`, `deal_value`, `expected_deal_value`, `expected_closure_date`, `probability`, and `lead` (the source lead).
- `CRM Lead Status` and `CRM Deal Status`: each site defines its own statuses. Read them once with `fields` `name`, `type` and `position`, and reuse the result. The `type` field gives the meaning: `Open`, `Ongoing`, `On Hold`, `Won` or `Lost`.
- `CRM Organization` holds companies. `Contact` holds people: emails in `email_ids`, phones in `phone_nos`, organization in `company_name`.
- `FCRM Note` (`title`, `content`), `CRM Task` (`title`, `status`: Backlog, Todo, In Progress, Done or Canceled, `priority`, `assigned_to`, `due_date`) and `CRM Call Log` link to a lead or deal through `reference_doctype` and `reference_docname`.
- A plain reminder "for me" is a Frappe `ToDo` (`description`, `allocated_to` = the user, `date`). Make a `CRM Task` only when the user says task or follow-up, or names a lead or deal.

Call `describe` only for a field not listed here, once per doctype in a chat.

## 2. Reading data

Read the least data that answers the question: each tool result goes to the model again at every later step.

- **Fields and limit.** Pass only the `fields` that the answer needs. Keep `limit` to the rows that you show. To get one record, filter by `name`.
- **"My" records.** Filter leads by `lead_owner` and deals by `deal_owner` = the current user; my tasks by `assigned_to`; my notes by `owner`.
- **Find a record by text.** For an exact organization name, `read_records("CRM Deal", {"organization": <name>})`. For partial text, a name, email or phone fragment, call `crm.api.search.search_records` with `query`, and optionally `doctypes` (such as `["CRM Deal"]`) and `limit` (rows per doctype, default 5). It returns `doctype`, `name`, `title` and the matched fields (a Contact also `company_name`), and needs no approval. When a name may be misspelled, add `suggest: true`: if the text finds nothing, the rows of the closest spelling come back, each with `corrected_query`; tell the user which text was used.
- **Lists.** Call `read_records` or `run_report`, so the user gets a table. Do not write the records out as text.
- **Home page figures.** Try these first: they are small, apply the Sales Hierarchy and need no approval. Call `crm.api.home.get_widget` with `widget`, and optionally `doctype` (`Lead`, `Deal` or `Both`) and `period` (`this_month` for the calendar month so far, `last_week`, `last_month` (the last 30 days, the default) or `last_3_months`). Each reply has `period`, `from_date` and `to_date`. Widgets: `won_this_month` (`value` and `count` of deals won), `expected_revenue`, `funnel_conversion`, `top_open_deals`, `no_next_step`, `todays_meetings`, and for managers `team_overview` and `team_replies_waiting` (rows name each user in `full_name` or `owner_full_name`). For lists, call `crm.api.home.get_tab` with `widget` and `tab`: `tasks` (`all`, `due`, `upcoming`, `unlinked`), `leads_and_deals` (`replies`, `new`), and for managers `overdue_and_unassigned` (`overdue`, `unassigned`).
- **Counts.** Call `read_records` with `limit: 1` and use `total`.
- **Stale or idle records.** `modified` misses notes, tasks and calls. For "no activity since", read the records, then call `crm.api.record.get_last_activity` with `doctype` and `names` (at most 50). Rows: `name`, `last_activity`, `type`, stalest first.
- **Sums, averages and rankings.** Do not read rows to add them up. Run `execute` with `read_only: true` and return only the totals, for example `frappe.get_list("CRM Deal", fields=["deal_owner", {"SUM": "deal_value", "as": "value"}, {"COUNT": "*", "as": "deals"}], filters=..., group_by="deal_owner")`. Write SQL functions as dicts. `get_list` rejects them as strings. Do not use `get_all`, because it skips permissions.
- **Currencies.** `deal_value` is in the deal's `currency`. For the base currency, multiply each row by `exchange_rate` inside `execute`, and return only the totals.
- **Latest messages.** For the latest on a record, or for context to write a message, read the last two emails: `read_records("Communication", {"reference_doctype": <doctype>, "reference_name": <name>, "communication_medium": "Email"}, ["name", "subject", "sender", "content", "communication_date"], limit: 2, order_by: "communication_date desc")`. On sites with the WhatsApp app, also read the last two `WA Message` rows. Read the full timeline only when the user asks for the history; it has no WhatsApp.

## 3. Operations

Call the methods this skill names with `call_api` directly. Use `find_apis` and `describe_api` only for other methods.

- Convert a lead: call `crm.api.lead.convert_to_deal` with `lead`. It makes the deal, contact and organization and marks the lead converted. It returns the deal name. It refuses a lead that is already converted; pass `if_converted: "Return Existing"` to get that lead's deal instead.
- Read a timeline: `crm.api.record.get_activities` with `doctype` and `name`. It returns `activities` oldest first, each with `type`, `timestamp`, `author` and `data`. `visible_types`, such as `["email"]`, loads only those types.
- Change deal contacts: call `add_contact`, `remove_contact` or `set_primary_contact` in `crm.api.deal`, each with `deal` and `contact`.
- Add a note: `create` an `FCRM Note` with `title`, `content`, `reference_doctype` and `reference_docname`. Call `crm.api.activity.add_comment` (`reference_doctype`, `reference_name`, `content` as HTML) only when the user says comment.
- Draft or send an email: load the `crm/crm-email` skill first. It finds the right template and keeps drafts short.
- Assign an owner: set `lead_owner` or `deal_owner`. CRM then shares and assigns the record to that user.
- Log a call: `crm.api.activity.log_call` with `reference_doctype`, `reference_name`, `type` (`Incoming` or `Outgoing`), `duration` (seconds) and `note` (text). It makes the note and fills in both numbers.
- Save a list view: `crm.api.lists.save_view` with `doctype`, `label`, and optionally `filters` (`"@me"` is the user), `view_type` (`list`, `group_by`, `kanban` or `cards`), `order_by`, `columns` and `is_pinned`. Pass `name` to change a saved view.
- List notes as the Notes page does: `crm.api.lists.get_list_view` with `doctype: "FCRM Note"`, `view_type: "cards"` and the `fields` you need. The answer has `records` and `link_titles` (`"<doctype>::<name>"` to the title of each linked lead, deal and user).
- Write or change a page script (tabs, fields, header buttons on a record page): load the `crm/page-scripts` skill.
- Create or change a workflow automation: load the `crm/automations` skill first. It discovers the site's triggers and actions, validates each step and creates new flows disabled for review.
- See how a doctype's pages show: `crm.api.customize.get_script_context` with `doctype` (System Manager). Its `views` gives the list page's view types, `default_view` and `record` (`"dialog"` when a record opens in a dialog). With `view: "Cards"`, `keys` are what a `cards.js` can set; check a draft with `check_script` (`save_script` does not take it).
- Read a call: `crm.api.activity.get_call_log` with `name`. It gives the call's fields, `contact` (the other party), `reference` (its lead or deal: `doctype`, `name`, `title`, `status`), and its `notes` and `tasks`.
- Create a lead from a call: `crm.api.lead.create_lead_from_call_log` with `call_log` (the call log's name) and `lead_details` (an object of CRM Lead fields, such as `{"first_name": "Asha"}`).

## 4. Traps

- **Do not make a deal from a lead's data yourself.** Use `convert_to_deal`, or the lead stays unconverted and unlinked.
- **A lead with a `Lost` status cannot be converted.**
- **A `Lost` status needs `lost_reason`.** When `lost_reason` is `Other`, `lost_notes` is also required.
- **Forecasting can make deal fields mandatory.** With it on in `FCRM Settings`, a deal save needs `expected_deal_value` and `expected_closure_date`.
- **Statuses are site data.** Do not assume `New`, `Qualified` or `Won` exist. Read the status doctypes.

## 5. Questions about work to do

- **Who is waiting on a reply.** `awaiting_reply_since` is set on `CRM Lead` and `CRM Deal`. Leave out leads with `converted = 1` and records whose status type is not `Open` or `Ongoing`. Count records, not people.
- **Facts with no field.** "Renewal", "at risk" and contract dates have no field. Take them only from a message or note, and say which. Do not infer them.
- **Follow-ups.** `CRM Task` keeps no completion date and no old due dates, so "missed" is unknown. Say "due and still open". All-day tasks are overdue after their day ends.
- **Team questions.** Count a record for its owner, or its first assignee if it has no owner, and never for both. Read as the user: a manager in the Sales Hierarchy sees only their subtree, and no leads without an owner or assignee. Say so when the answer covers only part of the team.
- **Response time.** `first_response_time` and `first_responded_on` are wrong for WhatsApp and calls, and mix working hours with wall-clock time. For records nobody answered in time, use `response_by` in the past with `first_responded_on` and `last_outbound_at` both empty.
- **Pipeline.** `status_change_log` on a deal holds each move with `from`, `to` and `to_date`. Order stages by `CRM Deal Status.position`. Treat `Lost` and `On Hold` as exits, not steps. The open row, with no `to_date`, gives the time in the current stage. Work out stage times inside `execute` and return only the results.

## 6. Questions about people and performance

- **"Agent", "rep", "salesperson", "my team" and "my organization".** On a site with CRM these mean CRM sales users: enabled users with the Sales User or Sales Manager role, not Administrator. Do not ask whether the user means AI agents, telephony agents or employees.
- **"Best", "top" or "performing" with no measure.** Rank by the value of deals won: deals whose status type is `Won`, by `deal_owner`, with `closed_date` in the period, summing `deal_value` × `exchange_rate` as in section 2. Show the number of deals won beside it. With no period given, use the last 30 days.
- **Answer first, then offer other measures.** Say what the ranking used, such as "By value of deals won in the last 30 days". Then offer: deals won by count, open pipeline, replies waiting, overdue follow-ups, or calls made.
- **Win rate.** Only won deals get a `closed_date`. For lost deals in a period, use the `status_change_log` row whose `to` status has type `Lost`, with its `to_date`.

## 7. Links

When an answer names a lead, deal, contact or organization, link it to its CRM page. Use the document `name` in the path and the person or company as the link text, for example `[Asha Rao](/crm/leads/CRM-LEAD-2026-00042)`.

- Lead: `/crm/leads/<name>`
- Deal: `/crm/deals/<name>`
- Contact: `/crm/contacts/<name>`
- Organization: `/crm/organizations/<name>`
- Task, note or call log: `/crm/tasks/<name>`, `/crm/notes/<name>`, `/crm/call-logs/<name>`. They open in a dialog over the list; `<address>/page` is the full page.

Do not link to `/app/...`: sales users often cannot open desk pages.

## 8. Writing messages

For emails, WhatsApp messages, comments and notes.

- **Short and plain.** Write only what the reader needs. Use the language of the last message on the record.
- **Facts only.** Use only facts from the record and its messages. Do not invent prices, dates or promises.
- **Show before it reaches a customer.** Show the draft of an email or WhatsApp message first. Send it only after the user agrees, through a tool whose approval shows the recipients and the content. Do not send from `execute`, because its approval shows only your description.
