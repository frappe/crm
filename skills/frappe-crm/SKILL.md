---
name: frappe-crm
description: Work with Frappe CRM sales data and the sales team (agents, reps). Use for leads, deals, contacts, organizations, pipeline, revenue, follow-ups, notes, tasks, owners and team performance, when the site runs the CRM app.
---

# Frappe CRM

CRM tracks sales in two documents. A `CRM Lead` is a prospect that is not yet qualified. A `CRM Deal` is a qualified opportunity, usually made by converting a lead. Every step here is a document read or write, or a whitelisted method, so it works the same from the site's assistant, MCP or frappectl. Each user sees the leads and deals that their roles and the sales hierarchy allow.

## 1. Data model

- `CRM Lead`: a person (`first_name` is required) and an `organization` name as text. Also `email`, `mobile_no`, `status`, `lead_owner`, `source`, and `converted` (1 after conversion).
- `CRM Deal`: `organization` links to a `CRM Organization`. The `contacts` table links `Contact` records, with one marked `is_primary`. Also `status`, `deal_owner`, `deal_value`, `expected_deal_value`, `expected_closure_date`, `probability`, and `lead` (the source lead).
- `CRM Lead Status` and `CRM Deal Status`: each site defines its own statuses. Read them once with `fields` `name`, `type` and `position`, and reuse the result. The `type` field gives the meaning: `Open`, `Ongoing`, `On Hold`, `Won` or `Lost`.
- `CRM Organization` holds companies. `Contact` holds people, with emails in `email_ids` and phones in `phone_nos`.
- `FCRM Note` (`title`, `content`) and `CRM Task` (`title`, `status`, `priority`, `assigned_to`, `due_date`) link to a lead or deal through `reference_doctype` and `reference_docname`.
- `CRM Call Log` records calls. Its `reference_doctype` and `reference_docname` point to the lead or deal.

These fields answer most questions. Call `describe` only for a field that is not listed here, and only once for each doctype in a chat.

## 2. Reading data

Each tool result stays in the chat and goes to the model again at every later step. Read the least data that answers the question.

- **Fields and limit.** Pass only the `fields` that the answer needs. Keep `limit` to the rows that you show. To get one record, filter by `name`.
- **Find a record by text.** For a name, email, phone fragment or company, such as "the deal for Acme", call `crm.api.command_palette.search_records` with `query`, and optionally `doctypes` (such as `["CRM Deal"]`) and `limit` (rows per doctype, default 5). It returns `doctype`, `name`, `title` and the matched fields, and needs no approval. When a name may be misspelled, add `suggest: true`: if the text finds nothing, the rows of the closest spelling come back, each with `corrected_query`; tell the user which text was used.
- **Lists.** Call `read_records` or `run_report`, so the user gets a table. Do not write the records out as text.
- **Home page figures.** Try these first. They are small, apply the Sales Hierarchy and need no approval. Call `crm.api.home.get_widget` with `widget`, and optionally `doctype` (`Lead`, `Deal` or `Both`) and `period` (`this_month` for the calendar month so far, `last_week`, `last_month` (the last 30 days, the default) or `last_3_months`). Each reply has `period`, `from_date` and `to_date`. Widgets: `won_this_month`, `expected_revenue`, `funnel_conversion`, `top_open_deals`, `no_next_step`, `todays_meetings`, and for managers `team_overview` and `team_replies_waiting` (rows name each user in `full_name` or `owner_full_name`). For lists, call `crm.api.home.get_tab` with `widget` and `tab`: `tasks` (`all`, `due`, `upcoming`, `unlinked`), `leads_and_deals` (`replies`, `new`), and for managers `overdue_and_unassigned` (`overdue`, `unassigned`).
- **Counts.** Call `read_records` with `limit: 1` and use `total`.
- **Sums, averages and rankings.** Do not read rows to add them up. Run `execute` with `read_only: true` and return only the totals, for example `frappe.get_list("CRM Deal", fields=["deal_owner", {"SUM": "deal_value", "as": "value"}, {"COUNT": "*", "as": "deals"}], filters=..., group_by="deal_owner")`. Write SQL functions as dicts. `get_list` rejects them as strings. Do not use `get_all`, because it skips permissions.
- **Currencies.** `deal_value` is in the deal's `currency`. For the base currency, multiply each row by `exchange_rate` inside `execute`, and return only the totals.
- **Latest messages.** For the latest on a record, or for context to write a message, read the last two emails: `read_records("Communication", {"reference_doctype": <doctype>, "reference_name": <name>, "communication_medium": "Email"}, ["name", "subject", "sender", "content", "communication_date"], limit: 2, order_by: "communication_date desc")`. On sites with the WhatsApp app, also read the last two `WA Message` rows. Call `crm.api.record.get_activities` only when the user asks for the full history.

## 3. Operations

- Convert a lead: call `crm.api.lead.convert_to_deal` with `lead`. It makes the deal, contact and organization and marks the lead converted. It returns the deal name. It refuses a lead that is already converted; pass `if_converted: "Return Existing"` to get that lead's deal instead.
- Read a timeline: GET `crm.api.record.get_activities` with `doctype` and `name` (a lead, a deal or any record). It returns `activities`: field changes, emails, comments, calls, notes, tasks and attachments, oldest first, each with `type`, `timestamp`, `author` and `data`. Pass `visible_types`, such as `["email", "comment"]`, to load only some types.
- Change deal contacts: call `add_contact`, `remove_contact` or `set_primary_contact` in `crm.api.deal`, each with `deal` and `contact`.
- Add a comment: POST `crm.api.activity.add_comment` with `reference_doctype`, `reference_name` and `content` (HTML).
- Draft or send an email: load the `crm/crm-email` skill first. It finds the right template and keeps drafts short.
- Assign an owner: set `lead_owner` or `deal_owner`. CRM then shares the document with that user and assigns it to them.
- List notes as the Notes page does: POST `crm.api.lists.get_list_view` with `doctype: "FCRM Note"`, `view_type: "cards"` and the `fields` you need, such as `["title", "reference_doctype", "reference_docname", "owner", "modified"]`. A cards answer has `records` with only those fields and no `columns`. `link_titles` maps `"<doctype>::<name>"` to the title of each linked lead, deal and user.
- Write or change a page script (tabs, fields, header buttons on a record page): load the `crm/page-scripts` skill.
- See how a doctype's pages show: GET `crm.api.customize.get_script_context` with `doctype` (System Manager). Its `views` is the doctype's `views.json`: `views` (the list page's view types, such as `["list", "cards"]` for notes), `default_view` (the one it opens on until the user sets a default) and `record` (`"dialog"` when a record opens in a dialog). With `view: "Cards"` its `keys` are what a `cards.js` can set: `title`, `subtitle`, `body`, `bodyLines` (1 to 6), `footer` (up to 2 fields) and `columns`. A `cards.js` is CRM's own file: check a draft with `check_script`; `save_script` does not take it.
- Read a call: GET `crm.api.activity.get_call_log` with `name`. It gives the call's fields, `contact` (the other party), `reference` (its lead or deal: `doctype`, `name`, `title`, `status`), and its `notes` and `tasks`.
- Create a lead from a call: POST `crm.api.lead.create_lead_from_call_log` with `call_log` (the call log's name) and `lead_details` (an object of CRM Lead fields, such as `{"first_name": "Asha"}`).

## 4. Traps

- **Do not make a deal from a lead's data yourself.** Use `convert_to_deal`, or the lead stays unconverted and loses its link to the deal.
- **A lead with a `Lost` status cannot be converted.**
- **A `Lost` status needs `lost_reason`.** When `lost_reason` is `Other`, `lost_notes` is also required.
- **Forecasting can make deal fields mandatory.** When it is on in `FCRM Settings`, every deal save needs `expected_deal_value` and `expected_closure_date`.
- **Statuses are site data.** Do not assume `New`, `Qualified` or `Won` exist. Read the status doctypes.

## 5. Questions about work to do

- **Who is waiting on a reply.** `awaiting_reply_since` is set on `CRM Lead` and `CRM Deal`. Leave out leads with `converted = 1` and records whose status type is not `Open` or `Ongoing`. One record is one count, so two records for one person count twice.
- **Reading a conversation.** `get_activities` does not list WhatsApp. On sites with the WhatsApp app, also read `WA Message` by `reference_doctype` and `reference_docname`.
- **Facts with no field.** "Renewal", "at risk" and contract dates have no field. They can come only from a message or a note, so say which one you read. Do not infer them.
- **Follow-ups.** `CRM Task` keeps no completion date and no old due dates, so "missed" cannot be worked out. Say "due and still open". All-day tasks are overdue after their day ends.
- **Team questions.** Count a record for its owner, or its first assignee if it has no owner, and never for both. A manager in the Sales Hierarchy sees only their subtree, and does not see leads with no owner or assignee.
- **Response time.** `first_response_time` and `first_responded_on` are wrong for WhatsApp and calls, and mix working hours with wall-clock time. To find records nobody answered in time, use `response_by` in the past with `first_responded_on` and `last_outbound_at` both empty.
- **Pipeline.** `status_change_log` on a deal holds each move with `from`, `to` and `to_date`. Order stages by `CRM Deal Status.position`. Treat `Lost` and `On Hold` as exits, not steps. The open row, with no `to_date`, gives the time in the current stage. Work out stage times inside `execute` and return only the results.

## 6. Questions about people and performance

- **"Agent", "rep", "salesperson", "my team" and "my organization".** On a site with CRM these mean CRM sales users: enabled users with the Sales User or Sales Manager role, not Administrator. Do not ask whether the user means AI agents, telephony agents or employees.
- **"Best", "top" or "performing" with no measure.** Rank by the value of deals won: deals whose status type is `Won`, by `deal_owner`, with `closed_date` in the period, summing `deal_value` × `exchange_rate` as in section 2. Show the number of deals won beside it. With no period given, use the last 30 days.
- **Answer first, then offer other measures.** Give the ranking with one line on what it used, for example "By value of deals won in the last 30 days". Then offer: deals won by count, open pipeline (`expected_deal_value`), replies waiting, overdue follow-ups, or calls made.
- **Win rate.** Only won deals get a `closed_date`. For lost deals in a period, use the `status_change_log` row whose `to` status has type `Lost`, with its `to_date`.
- **Whose people.** Read records as the user, so the Sales Hierarchy applies: a manager in the hierarchy sees their subtree only. Say so when the answer covers only part of the team.

## 7. Links

Each time an answer names a lead, deal, contact or organization, link it to its page in the CRM app, so the user can open it. Use the document `name` in the path and the person or company as the link text, for example `[Asha Rao](/crm/leads/CRM-LEAD-2026-00042)`.

- Lead: `/crm/leads/<name>`
- Deal: `/crm/deals/<name>`
- Contact: `/crm/contacts/<name>`
- Organization: `/crm/organizations/<name>`
- Task, note or call log: `/crm/tasks/<name>`, `/crm/notes/<name>`, `/crm/call-logs/<name>`. They open in a dialog over the list; `<address>/page` is the full page.

These addresses come from `crm/api/page_routes.json`. Do not link to `/app/...`. Sales users often cannot open desk pages.

## 8. Writing messages

These rules apply to emails, WhatsApp messages, comments and notes. For an email, also load `crm/crm-email`.

- **Short and plain.** Write only what the reader needs. Use the language of the last message on the record.
- **Facts only.** Use only facts from the record and its messages. Do not invent prices, dates or promises.
- **Show before it reaches a customer.** Show the draft of an email or WhatsApp message first. Send it only after the user agrees, through a tool whose approval shows the recipients and the content. Do not send from `execute`, because its approval shows only your description.
