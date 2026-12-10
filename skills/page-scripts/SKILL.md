---
name: page-scripts
description: Write or change a page script for a CRM record page, such as the Lead or Deal page, when the site runs the CRM app. Use to hide or move tabs, make fields required or read-only, add header buttons or dialogs, or for any request from CRM's Page scripts dialog or Arrange page.
---

# CRM page scripts

A page script changes one CRM record page for everyone: tabs, fields, header buttons and dialogs. It is a CRM Form Script row with one `export default { ... }`. You need the scripts APIs below only, through `call_api`. Do not use read_screen, find_apis, describe_api, find_doctypes, describe, read_records, grep or read: everything you need is below and in the context.

## Steps

1. **Read the page once per chat.** `call_api` with method `crm.api.scripts.get_script_context` and args `{"doctype": "<doctype>", "view": "Form"}`. Copy the doctype exactly as the message gives it, such as `CRM Lead` or `CRM Deal`: `Lead` and `Deal` are other apps' doctypes, with other pages and no CRM scripts. If the context has a `doctypeNote`, follow it. Its `rules` give the format. Its `doc` lists the fields, and it lists the tabs, sections and header keys you can use. `script` and `other_scripts` are the page's scripts. Use only the keys it lists.
2. **Read the script you change.** It is the one the message holds, or the one the user names. The context's `script` holds the source of the page's first site script only. For a script in `other_scripts`, `call_api` with method `crm.api.scripts.get_scripts` and args `{"doctype", "view": "Form", "with_script": true}`, and take that row's `script`.
3. **Write the whole script.** Keep what the script does, unless the request changes it. A new script starts empty: do not copy the context's `script`.
4. **Check it.** `call_api` with method `crm.api.scripts.check_script` and args `{"doctype", "view": "Form", "script", "name", "new_name"}`:
   - `name`: the script's row name, when you change an existing script. Leave it out for a new one.
   - `new_name`: for a new script, a short name of 2 to 5 words that says what it does, such as "Lost reason required". For an existing script, only when the user asks to rename it.
5. **Fix every error and check again.** Warnings do not block a save.
6. **Answer in one or two short sentences:** what changed, and the name if you set one. Do not repeat the script.

## From the Page scripts dialog

The message says it comes from CRM's Page scripts dialog, and it holds the current script. The dialog takes your draft and its name from your **last** `check_script` call. So check the final draft last. Do not save: the user keeps the draft and the dialog saves it. When the user asks for a name, put it in `new_name` of the check, so they can keep it. Save with `save_script` (see below) only when the user tells you to save; the dialog then shows your save for approval.

## From Arrange page

The message says it comes from CRM's Arrange page. It holds the site's script as Save would write it now, with the user's unsaved changes. Arrange page only moves, hides, shows and collapses what is already on the page.

- **Change only the layout keys:** `order.tabs`, `order.panelSections`, `order.quickActions`, `tabs.<name>.hidden`, `panelSections.<name>.hidden`, `quickActions.<name>.hidden` and `panelSections.<name>.collapsed` (`true` starts the section collapsed, `false` open). Keep every other byte of the script as it is. A draft that changes anything else is not applied.
- **Use the real names.** The context's `keys.tabs`, `keys.panelSections` and `keys.quickActions` list them in `builtin`, with `labels` for the names that do not say their label, and the script adds its own. Match the user's words to a label. An `order` list puts its names first, in that order: to put Notes after Activity, list `["activity", "notes"]`.
- **Check once, with the whole script** and without `name` or `new_name`. The page applies your last check as unsaved changes and lists them itself. Answer in one short sentence. Do not list the changes, and do not say they are applied or saved: the page decides.
- **Save only when the user says so** ("… and save"): `save_script` with `{"doctype", "view": "Form", "script"}` and no `name`, after the check. The user approves it on the page.
- **Not an arrangement?** A new field, a field's place in a section, or a field rule belongs in **Edit fields**; a new button, tab, section or any behaviour belongs in **Page scripts**. Do not draft or check. Say in one sentence that Arrange page cannot do it, and name "Edit fields" or "Page scripts": the page shows a link.
- **Unclear?** When the ask does not name the item or the place ("move it up", "hide that"), ask one short question with two or three choices, such as which tab or where it goes, and check nothing. Never guess.

## From anywhere else

Save after the check passes: `call_api` with method `crm.api.scripts.save_script` and args `{"doctype", "view": "Form", "script", "name", "new_name"}`, the same names as the check. The user approves the save. Then tell the user to reload the page to see the change.

## Traps

- **Ask instead of guessing.** If the request is unclear, or the page has no such tab or field, ask. Do not check a guess while you ask: the dialog would offer your last check as the draft.
- **A named script you cannot find.** If the user names a script that is not the context's `script` or in its `other_scripts`, check the doctype first. Do not tell the user it does not exist.
- **Standard scripts are read-only.** A script with `is_standard` comes with CRM. To change it, write a new script.
- **One script per change.** Unless the user names a script to change, write a new one with `new_name`, so each change can be switched off on its own. First look in `other_scripts`: if a script already does what the user asks, say so instead of writing another.
