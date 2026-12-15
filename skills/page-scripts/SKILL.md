---
name: page-scripts
description: Write or change a CRM record page script (Lead, Deal) to hide or move tabs, set field rules, or add header buttons and dialogs, when the site runs the CRM app. Also for CRM's Page scripts dialog.
---

# CRM page scripts

A page script changes one CRM record page for everyone: tabs, fields, header buttons and dialogs. It is a CRM Form Script row with one `export default { ... }`. You need the scripts APIs below only, through `call_api`. Do not use read_screen, find_apis, describe_api, find_doctypes, describe, read_records, grep or read: everything you need is below and in the context.

## Steps

1. **Read the page once per chat.** `call_api` with method `crm.api.customize.get_script_context` and args `{"doctype": "<doctype>", "view": "Form"}`. Copy the doctype exactly as the message gives it, such as `CRM Lead` or `CRM Deal`: `Lead` and `Deal` are other apps' doctypes, with other pages and no CRM scripts. If the context has a `doctypeNote`, follow it. Its `rules` give the format. Its `doc` lists the fields, and it lists the tabs, sections and header keys you can use. `script` and `other_scripts` are the page's scripts. Use only the keys it lists.
2. **Read the script you change.** It is the one the message holds, or the one the user names. The context's `script` holds the source of the page's first site script only. For a script in `other_scripts`, `call_api` with method `crm.api.customize.get_scripts` and args `{"doctype", "view": "Form", "with_script": true}`, and take that row's `script`.
3. **Write the whole script.** Keep what the script does, unless the request changes it. A new script starts empty: do not copy the context's `script`.
4. **Check it.** `call_api` with method `crm.api.customize.check_script` and args `{"doctype", "view": "Form", "script", "name", "new_name"}`:
   - `name`: the script's row name, when you change an existing script. Leave it out for a new one.
   - `new_name`: for a new script, a short name of 2 to 5 words that says what it does, such as "Lost reason required". For an existing script, only when the user asks to rename it.
5. **Fix every error and check again.** Warnings do not block a save.
6. **Answer in one or two short sentences:** what changed, and the name if you set one. Do not repeat the script.

## From the Page scripts dialog

The message says it comes from CRM's Page scripts dialog, and it holds the current script. The dialog takes your draft and its name from your **last** `check_script` call. So check the final draft last. Do not save: the user keeps the draft and the dialog saves it. When the user asks for a name, put it in `new_name` of the check, so they can keep it. Save with `save_script` (see below) only when the user tells you to save; the dialog then shows your save for approval.

## Move, hide or collapse tabs, sections and quick actions

- **Use the layout keys:** `order.tabs`, `order.panelSections`, `order.quickActions`, `tabs.<name>.hidden`, `panelSections.<name>.hidden`, `quickActions.<name>.hidden`, `panelSections.<name>.collapsed` (`true` starts the section collapsed, `false` open) and `panelSections.<name>.sticky` (`true` keeps the section at the top of the side panel while the rest scrolls; `people` and `sla` are kept there by default).
- **Use the real names.** The context's `keys.tabs`, `keys.panelSections` and `keys.quickActions` list them in `builtin`, with `labels` for the names that do not say their label, and the script adds its own. Match the user's words to a label. An `order` list puts its names first, in that order: to put Notes after Activity, list `["activity", "notes"]`.

## Actions with a form

- **A header action can open a form.** `form: { doctype, layout }` draws that Fields Layout (`Quick Entry` or `Required Fields`) in a dialog. `title` and `submitLabel` name the dialog and its button. `existing` adds a "Choose existing" switch per Link field: `{ organization: '<section>' }` swaps that layout section for the Link field, `['organization']` adds the Link field only.
- **`dialogSize` sets the dialog's width:** a frappe-ui Dialog size (`xs` to `7xl`), for the form and for the `input` dialog. Leave it out for `xl`. A phone shows a sheet.
- **The steps run in this order:** `defaults(page, values)` returns more starting values, `beforeRun(page, values)` throws to stop (`throw page.fields.setError('field', 'message')` marks the field), `run`, then `afterRun(page, result)`. `args(page, values)` gives the arguments of a `run` path when they are not the values.
- **CRM's own actions are patched, not replaced.** The context's `keys.header.builtin` (on a list, also `keys.rowActions.builtin`) lists them, and `actions` gives the form and the method of those that have one. On one of them, and on the List `create` (`keys.create.action`), a site script sets what `builtinTakes` (or `takes`) lists. `run`, `args` and `form` give the error `not_patchable`. To do something else, add a new action and hide CRM's; an action or row action the site adds takes anything. On the List, `create` as a function replaces CRM's New.
- **A Call Log's actions keep their place.** On CRM Call Log, `call_back`, `call_again`, `create_lead`, `add_note`, `add_task`, `add_follow_up` and `download_recording` draw where the call's summary puts them (main button, buttons, ⋯). A site script hides, relabels or re-icons them; `order.header` orders them within their place. An old script's `onCreateLead(log, details, close)` still runs but is deprecated: set `create_lead`'s `defaults` or `beforeRun` instead. The Call Logs list's row action `rowActions.create_lead` is the same action: in a List script its hooks get the row, `(page, row, values)` and `(page, row, result)`.

Patch CRM Lead's Convert:

```js
export default {
  header: {
    convert: {
      dialogSize: '3xl',
      beforeRun(page, values) {
        if (!values.status) throw page.fields.setError('status', 'Pick a status')
      },
    },
  },
}
```

Hide it and add your own:

```js
export default {
  header: {
    convert: { hidden: true },
    make_deal: {
      label: 'Make deal',
      form: { doctype: 'CRM Deal', layout: 'Quick Entry', existing: ['organization'] },
      args: (page, values) => ({ doc: { ...values, lead: page.doc.name } }),
      run: 'crm.api.deal.create_deal',
      afterRun: (page, deal) => page.open('CRM Deal', deal),
    },
  },
}
```
- **UI only.** `defaults`, `beforeRun` and `afterRun` run only for a user in the browser. An agent or an API client calls the method and skips them. A rule every caller must obey goes in a DocType Event Server Script, not in `beforeRun`.

## A key for an action

A header or quick action takes `shortcut: 'Shift+P'`: Shift and one letter. The key runs the action on its page. Do not use a bare letter, Shift+X, a ⌘ or Ctrl key, or one key for two actions: `check_script` refuses them.

```js
export default {
  header: { quote: { label: 'Make quote', run: 'my_app.api.make_quote', shortcut: 'Shift+Q' } },
}
```

## Only for me

A layout change "for me" (my page, only I see it) is the user's own layout, not a script. Any user with read on the doctype has one per doctype; it is the last layer, over every script. Read it with `crm.api.record.ui.get_my_page_layout` (GET, `{"doctype"}`), save it with `crm.api.record.ui.save_my_page_layout` (POST, `{"doctype", "layout"}`), and remove it with `crm.api.record.ui.reset_my_page_layout` (POST, `{"doctype"}`). `layout` is JSON with the layout keys only: `order.tabs`, `order.panelSections`, `order.quickActions`, and `hidden`, `collapsed`, `sticky` on items of `tabs`, `panelSections` and `quickActions` (`collapsed` and `sticky` on sections only). Save sends the whole layout: read it first and change it. A change for the whole team, or anything other than layout keys, is a script with `save_script`. A team save never changes a user's own layout.

## From anywhere else

Save after the check passes: `call_api` with method `crm.api.customize.save_script` and args `{"doctype", "view": "Form", "script", "name", "new_name"}`, the same names as the check. The user approves the save. Then tell the user to reload the page to see the change.

## Commands of other apps

The context's `page` lists each installed app's frontend commands as `<app>.<name>`, with their arguments and one line, such as `telephony.makeCall: ({number}) Start a call in the call bar.` Call one with one object of named arguments: `run: (page) => page.telephony.makeCall({ number: page.doc.mobile_no })`. Use only the commands the context lists: an app that is not installed has none, and `check_script` refuses them. A backend API is not a command: call it with `page.call` and its real method path.

## Traps

- **Ask instead of guessing.** If the request is unclear, or the page has no such tab or field, ask. Do not check a guess while you ask: the dialog would offer your last check as the draft.
- **A named script you cannot find.** If the user names a script that is not the context's `script` or in its `other_scripts`, check the doctype first. Do not tell the user it does not exist.
- **A replaced page runs no page script.** When the context's `views` has `record` or `list` with a page name (not `"dialog"`), an app's page draws in place of that page, and a Form or List script does not run there. Tell the user. The standard page is still at the same address with `?standard=1`.
- **Standard scripts are read-only.** A script with `is_standard` comes with CRM. To change it, write a new script.
- **One script per change.** Unless the user names a script to change, write a new one with `new_name`, so each change can be switched off on its own. First look in `other_scripts`: if a script already does what the user asks, say so instead of writing another.
