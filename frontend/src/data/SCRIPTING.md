# Page extensions

A doctype changes its generic list page (`/crm/<slug>`) and generic record page (`/crm/<slug>/<name>`) through one API: CRM's class controller. The runtime is `script.js` (it loads and runs the classes), `scriptSettings.js` (the settings below), `document.js` (record hooks) and `listScript.js` (list hooks). The full guide to form scripts, with field hooks, dialogs and field overrides, is [.pi/feats/form-scripting/guide.md](../../../.pi/feats/form-scripting/guide.md). This file lists the page extension settings and the backend list hooks.

## Where a script lives

| Source | Record page | List page | Runs |
| --- | --- | --- | --- |
| A file CRM bundles | `frontend/src/doctypes/<dt_slug>/record.js` or `record.ts` | `frontend/src/doctypes/<dt_slug>/list.js` or `list.ts` | First |
| A `CRM Form Script` row (`is_standard` for another app's rows) | `view` = `Form` | `view` = `List` | After the bundled file, one row after the other |

`<dt_slug>` is the doctype name in lower case with `_` for spaces, such as `crm_task`. A file exports one class per doctype, named after the doctype with no spaces (`class CRMTask`). A row holds the same class as text. Another app ships its scripts as standard `CRM Form Script` rows; it builds components with the `h` the controller gets.

A controller gets these helpers on `this`: `call`, `toast`, `createDialog`, `formDialog`, `router`, `socket`, `h`, `throwError`, `getMeta`, and `crm.makePhoneCall` and `crm.openSettings`. A record controller also gets `this.doc`. A list controller also gets `this.list` (the list's last response as `data`, and `reload()`). Record and list controllers also get `this.isPhone`, a read-only ref that is true below 640px, so one script can lay out for both widths.

The settings below are arrays (except `timelineRows`, an object, and `create`). Set them in `onLoad` or `onRender`, or push onto them. A value of the wrong type logs a warning and resets the setting. The setting names are reserved on every controller of that view: a script that keeps its own data in `this.header`, `this.tabOrder` or another setting name gets the setting instead, so rename that member.

## Record page

| Setting | Item | What it does |
| --- | --- | --- |
| `header` | `{ label, icon, onClick, group, buttonLabel, items }`, `{ label, icon, onClick, primary: true, disabled, tooltip }`, or `{ name, component, props, commands }` | Buttons and menus in the page header. An item with a `component` draws it in the header instead; on a phone, in a row under the record's title. To keep a component off phones, leave it out while `this.isPhone.value` is true. Give a component `commands` to put its actions in the command palette (see [Command palette](#command-palette)). An item with `primary: true` is the record's main action: a solid button after Save, and on a phone at the end of the row under the title; its `tooltip` shows also while it is `disabled`, and the command palette shows it greyed while it is disabled, with the `tooltip` as the reason. |
| `statuses` | A status name | The options of the `status` Select in the header, in this order. Only names the field has. |
| `tabs` | `{ name, label, icon, component, props, condition, value, linkedList, action }` | Adds a tab, or patches a built-in tab of the same `name` (any case). A `condition` that is false hides it. `action` is the `+` at the end of the tab bar while the tab is open (see below). |
| `tabOrder` | A tab name or value | Moves these tabs to the front, in this order. The other tabs keep their order. Unknown names are skipped. |
| `panelSections` | `{ name, label, title, component, props, opened, condition, linkedList, phone, glance, row, icon, action, count, commands }` | A `name` of a Side Panel layout section replaces that section with the component, or with the `linkedList`'s records. Any other name adds a section after the layout's sections. A `condition` that is false drops the section of that `name`, `connections` and `sla` included. `phone`, `glance` and `row` place it on a phone, where `icon`, `action` and `count` serve its tab (see below). |
| `panelSectionOrder` | A panel section name | Moves these side panel sections to the front, in this order: a Side Panel layout section's name, a script section's `name`, or `connections`. The other sections keep their order. Unknown names are skipped. |
| `quickActions` | `{ key, label, shortLabel, icon, condition, run, component, props }` | Adds an action to the record's quick actions, after Email and before Comment: the side panel's row and its collapsed strip, and the phone's bar. `shortLabel` replaces `label` on the phone's bar, where one line fits; the More sheet, the side panel and the command palette show `label`. `icon` is a `lucide-*` class. A `condition` (a value, or a function the page reads again as the record changes) that is false hides it. A click calls `run`. A `component` draws the action itself in the side panel's row, such as a button that opens a popover; the collapsed strip, the row's `⋯`, the phone's bar and the command palette still call `run`. |
| `activityTabs` | `calls`, `tasks` or `notes` | Shows these tabs before the record has such rows, to a user who may add one (Calls while calling is on), with their `+` and the side panel's New task and New note. Set it only when the doctype's controller adds those rows to its timeline (`get_additional_activities`), as CRM Lead and CRM Deal do; without it, the tabs show once the timeline has rows. |
| `timelineRows` | `{ <type>: component }` or `{ <type>: { row, icon } }` | Draws the timeline's rows of that `type`, in place of CRM's renderer for it (`call`, `note`, `task`, `sla`). `row` gets the props `activity` (the row) and `tab` (the open tab's value), and may emit `changed` to refetch the timeline; `icon`, the gutter icon, gets `activity`. Wrap the components in `markRaw`. A type with no renderer that the timeline does not draw itself shows one line: its author, `data.text` or `data.title`, and its time. |

On a desktop the side panel shows a Connections section (`connections`) above the layout's sections, unless `panelSectionOrder` moves it: one row per doctype that links to the record, with its count, and a muted row for each doctype the user can create linked to it, after the rows with records. It shows 5 rows, then "Show N more", which shows the rest and becomes "Show less". A click on a row shows its 5 newest records, New and View all; the `+` on a row creates one with the link filled in, as a linkedList tab's New does. A doctype that a script's `linkedList` tab or panel section already lists is left out of the section and the Connections tab. The Connections tab shows only when the section does not: on a phone, or when a script turns the section off with `{ name: 'connections', condition: false }`. The section hides when it has no row.

A record whose `sla_status` is set shows an SLA section (`sla`) at the top of the side panel, above Connections, unless `panelSectionOrder` moves it: the time left to respond, or how long the response took, on a time bar, and the communication status with what set it.

On a phone, a panel section with a `component` is a tab named by its `title` or `label`, and the Details sheet shows only fields. A section with `phone: 'glance'` is a row under the record's card instead, at most 2 (the next ones are tabs), in `panelSectionOrder`; SLA is one. Its `glance` component draws the row's content: an icon, a short summary and an end, such as a chevron or a button that stops the click. It gets the same props as `component`; with no `glance`, the row shows the title and a chevron. A tap on the row opens `component` in a sheet headed `title`, else `label`. A `row` component instead draws the whole row and what a tap opens, with the section's `props`, as SLA's row does:

```js
this.panelSections = [
  { name: 'next_step', title: __('Next step'), component: NextStep, glance: NextStepRow, phone: 'glance' },
]
```

A section that is a tab may set its tab's `icon`, its `action` (`{ label, icon, run }`, the `+` at the end of the tab row) and its `count` (a number, or a computed), as the Deal's Contacts section does.

A tab's `action` is `{ label, icon, run }`, a button that calls `run`, or `{ label, icon, items }`, a `+ label` menu of `{ label, icon, run }` items. Activity's `+ New` menu lists the other tabs' one-button actions. An action with `menuItem` (`{ label, icon, run }`) shows that item in Activity's menu in its place, as the WhatsApp tab's Send template shows WhatsApp message there.

The page shows its tabs once the record controllers' `onLoad` and `onRender` finish, so it opens on the tab `tabOrder` puts first. It waits at most 3 seconds; after that the tabs show and a late `tabOrder` still moves them. Keep slow work in those hooks out of the way of the tabs: start it without `await`.

Field overrides (`setFieldProperty`), field change hooks, `onValidate`, `onSave` and the other record hooks work as on the built-in pages. The record header uploads, changes and removes the doctype's `image_field` with no script; an `image_field` with `fetch_from`, such as the Deal's organization logo, it only shows.

A tab, panel section, header or quick action `component` gets the props `doctype`, `docname`, `doc` and `tab` (or `section`, or `action`), then its own `props`. It may `inject('writeRecordEmail')`, a function that opens the record's email composer to an address; it is null on a phone when the doctype takes no email. A header component that changes the record, or what links to it, emits `reload`: the page then reloads the record, its activity, connections and linked lists.

A tab with `linkedList: { doctype, fieldname, label, addExisting }` lists the records of `doctype` whose Link field `fieldname` points to this record. With `childDoctype`, it lists the records of `doctype` with a row of that child table whose `fieldname` points to this record, such as a contact's deals through `{ doctype: 'CRM Deal', childDoctype: 'CRM Contacts', fieldname: 'contact' }`; a record with two such rows shows once, and there is no Add existing. It needs no component. The tab shows the count. While it is open, the page header shows New `label` (`label` is one record's name in English, translated by the page; the doctype when not set), which creates a record with the link filled in (plus `defaults`, an object or a function that may be async and returns one, over it; a `childDoctype` link fills only `defaults`): through the `create` of `doctype`'s list controller (see [List page](#list-page)) when it sets one, else through Quick Entry. With `addExisting: true` the button is an Add `label` menu with New and Add existing; Add existing picks a record of `doctype` and sets its `fieldname` to this record, for users who can write `doctype`; a record linked to another one is moved only after the dialog says so. On a phone, the tab's rows read like the list page's phone rows, without the `fieldname` column, and the tab ends in a row in place of the header button: "+ New `label`", "+ Add `label`" (a sheet with New and Add existing), or "Add existing `label`". The list controller loads when the tab opens. The list reads through `crm.api.list_view.get_list_view`, so the user's permissions apply.

A panel section takes the same `linkedList` in place of a `component`. Its header shows the section's `label` and the count, and a `+` with New and Add existing as the tab's header button has. A list of `Contact` shows contact rows: avatar, name and role. A click on a row opens a card with the contact's primary email and mobile no, where the user copies, emails (when the record takes email), calls (when calling is set up), and edits, adds or deletes values. The row's `⋯` opens the contact or removes it, which clears its `fieldname`. Other doctypes show one line per record: its title and status (or its first list column), which opens it. On a phone the section is a linked tab named by the section's `label`, unless a tab already lists the same `doctype` and `fieldname`.

```js
class CRMOrganization {
  onRender() {
    this.header = [
      { label: __('Enrich from website'), icon: 'lucide-sparkles', onClick: () => this.enrich() },
    ]
    this.tabs = [
      { name: 'Deals', icon: 'lucide-handshake', linkedList: { doctype: 'CRM Deal', fieldname: 'organization' } },
      { name: 'Connections', condition: false },
    ]
    this.tabOrder = ['deals', 'contacts']
    this.panelSections = [
      { name: 'contacts', label: __('Contacts'), linkedList: { doctype: 'Contact', fieldname: 'company_name', label: 'Contact', addExisting: true } },
      { name: 'score', label: __('Score'), component: { props: ['doc'], setup: (props) => () => this.h('div', { class: 'px-3' }, props.doc.score) } },
    ]
  }
}
```

## Command palette

The command palette (⌘K) lists the actions of the open record page in one group named after the doctype, in the page's order: the status and the header, the quick actions and the image, the people, the side panel sections from top to bottom, the tab actions, Go to tab, and the `⋯` menu. An action that is off shows greyed, with the reason at the end of the row; it does not run.

The page makes most commands from data it has already: the status, workflow actions, Submit, Cancel and Amend, Save (with unsaved changes), the header's buttons, the quick actions, Change image, Assign to, Share, each tab's `action` and `menuItem`, each section's `action`, the New and Add existing of a `linkedList`, Remove from `<record>` for a linked contact, the SLA status, Log a call (for a doctype with `calls` in `activityTabs`), Insert email template, and the `⋯` menu with Edit layout. A script adds nothing for these.

A header or panel section `component` draws its own actions, so the page cannot see them. Give its item `commands`, a function that returns the commands:

```js
this.panelSections = [
  {
    name: 'contacts_section',
    component: markRaw(DealContactsSection),
    commands: ({ docname, writeEmail }) => [
      { label: __('Set primary contact'), icon: 'lucide-star', items: () => this.getContactItems() },
    ],
  },
]
```

The page lists a section's `commands` before its `action`; a command with the same title as the `action` replaces it, as the Deal's Add contact step does on a desktop. The function gets `{ doctype, docname, doc, isPhone, writeEmail, reload }`. `writeEmail(address)` opens the record's email composer to an address, and is null when the doctype takes no email. `reload()` reloads the record and what links to it.

A command is `{ label, icon, run }`, or `{ label, icon, items }` for a second step: an array of commands, or a function (it may be async) that returns one. `label` shows as is, so translate it with `__()`. `icon` is a `lucide-*` name. `note` shows at the end of the row. `checked` ticks the row; a ticked row comes first in its step. `disabled: true` greys the row, with `note` as the reason. `alwaysShown: true` keeps the row whatever the user types, after the matches, as the Deal's Create new contact. `keywords` helps the search find it. `run` gets the typed text, such as the new contact's name.

A command must call the same functions that the component calls, so it works also while the section is closed, scrolled away, or on a phone where its tab or sheet is not open. The page reads `commands` each time the palette shows, so it can read the component's data (such as a cached resource) at that time. A `commands` function that throws adds no commands, and logs the error.

`commands` is a function, so only a record script (a bundled `record.js` or a class controller row) can set it. A page script (`export default { … }`) cannot.

The generic list page lists its New, the header's buttons, Open in Desk, Switch view, the open view's actions, Save view and Discard (with unsaved changes), Filter list, Sort by, Group by or Kanban columns, Edit columns or Kanban settings, Refresh list, and the toolbar's `⋯` items, in a group named after the list. While rows are selected, the bulk bar's actions, `bulkActions` included, come first in a group of their own ("3 selected").

## List page

| Setting | Item | What it does |
| --- | --- | --- |
| `header` | `{ label, icon, onClick, group, buttonLabel, items }` | Buttons and menus in the page header. |
| `columns` | `{ fieldname, format(value, row), component }` | Changes how the cells of a column draw. A `format` returns the text. A `component` gets the props `row`, `value` and `column`. It does not add or remove columns: the view settings do that. List and Group by views only. |
| `rowActions` | `{ label, icon, condition(row), onClick(row) }` | A `⋯` menu at the end of each row. A `condition` that throws hides the action on that row. `condition(row)` sees only the fields the list fetched: the view's columns, `name`, the title and image fields, `docstatus` on a submittable doctype and the Group by field, plus what `get_additional_list_data` adds. Any other field of the record is `undefined` there: add it as a column, or add it in `get_additional_list_data`. |
| `bulkActions` | `{ label, onClick({ list, selections, unselectAll, call, toast, $dialog, router }) }` | Actions on the selected rows, after the built-in ones. |
| `create` | A function `(values) => …`, or `{ component, props }` | Replaces Quick Entry for the Create button, the empty state, the kanban `+` and the New of a record's `linkedList` tab that lists this doctype. `values` holds the defaults, such as the kanban column's value or the linked tab's link. The linked tab reloads its list when the function's promise resolves, or when the dialog closes. A component gets `v-model` (open) and `defaults`. The command palette's Create Lead and Create Deal open the list page, then its `create`. |
| `switches` | `{ name, label, icon, filters, default, tag: { label, fields, condition(row), onClick(row) } }` | A switch in the list's `⋯` menu (a phone's `⋯` sheet). While it is on, its `filters` (a filter dict, such as `{ converted: 0 }`) go to the server with the user's filters, for the list, kanban, count, Breakdown and export. They show no chip and are never saved in a view or put in the URL; a user's own filter on the same field wins. `default` is its state until the user flips it; each user's choice is kept in their Frappe user settings for the doctype (key `crm_list_switches`). While it is off, a record for which `condition(row)` is true shows `tag` after its title (list row, kanban card, phone row), and a click on the tag runs `onClick(row)`; `fields` are the fields `condition` reads, fetched with the rows. |
| `emptyState` | `{ title, description, docsLink, icon }` | The empty list's text, a Documentation button, and its icon. Without it the page shows "No <doctype> yet" and the doctype's description. |

The list controller runs `onLoad` and then `onRender` once when the page opens, before the list first loads.

A link to the list page may bring filters of its own in the URL: Home's Brief records (`brief`, `brief_list`, …), one Data Import's records (`import`, `import_field`, …), or a record's linked records from Connections View all (`filters` as JSON, `linked_to` for the chip). The page applies them with the user's filters and shows one chip, such as "From today's brief", whose × clears them. They are never saved in a view.

A card dropped on another kanban column runs the record scripts' hook for the column field (such as `status()`), as a change on the record page does, then saves the field with what the hook set. The hook may stop the change (a Lost status asks for a reason, and Cancel stops it), which puts the card back.

```js
class CRMOrganization {
  onRender() {
    this.columns = [{ fieldname: 'website', format: (value) => (value ? new URL(value).host : '') }]
    this.rowActions = [
      { label: __('Open website'), icon: 'lucide-external-link', condition: (row) => row.website, onClick: (row) => window.open(row.website) },
    ]
    this.bulkActions = [
      { label: __('Enrich'), onClick: ({ selections, unselectAll }) => this.call('my_app.api.enrich', { names: [...selections] }).then(() => { unselectAll(); this.list.reload() }) },
    ]
    this.create = async (values) => {
      const fields = [{ fieldname: 'organization_name', fieldtype: 'Data', label: __('Name'), reqd: 1 }]
      const doc = await this.formDialog({ title: __('New organization'), fields, defaults: values })
      if (!doc) return
      await this.call('frappe.client.insert', { doc: { doctype: 'CRM Organization', ...doc } })
      this.list.reload()
    }
  }
}
```

## Kanban cards

A doctype's kanban cards read `frontend/src/doctypes/<dt_slug>/kanban.js` (or `kanban.ts`), a class controller like `list.js`. There is no `CRM Form Script` row for it yet. The page itself (`create`, `header`, `bulkActions`) stays in `list.js`, and `list.js` columns never change a card.

| Setting | Item | What it does |
| --- | --- | --- |
| `columns` | `{ fieldname, format(value, row), component }` | Changes how a card field draws, as the List page's `columns` change a cell. |
| `counts` | `'emails'`, `'comments'`, `'notes'`, `'tasks'` | The activity counts at the foot of a card, in this order. An unknown name is dropped with a warning. Without it, a card counts its emails (for a doctype that takes email) and its comments. |
| `activityTabs` | `'calls'`, `'tasks'`, `'notes'` | The record page's tabs the doctype's timeline holds, as the record script's `activityTabs`. A card's `+` adds a note, a task, or a call (with calling on and a phone number on the card). |

With no `kanban.js`, a card draws every field with the list's generic cells, counts its emails and comments, and has no `+`. A card shows the record page's status dot, except on a board split by that status; there each column's dot takes the status's colour until the user picks one.

```js
class CRMLead {
  onRender() {
    this.columns = [WEBSITE_COLUMN]
    this.counts = ['emails', 'comments', 'notes', 'tasks']
    this.activityTabs = ['calls', 'tasks', 'notes']
  }
}
```

## Old names and old scripts

| Old | New | What happens |
| --- | --- | --- |
| `this.actions` | `this.header` | Works, and logs a deprecation warning once per script. Its items show after the `header` items. It is a list of its own, which every controller of the page shares, as on v16: assigning it cannot remove the bundled header items, such as a lead's Convert to deal. |
| `frontend/src/doctypes/<dt_slug>/form.js` | `record.js` | Renamed; the `CRM Form Script.view` value `Form` stays. |
| `setupForm` returning `actions`, `statuses` | A class with `header`, `statuses` | Still runs on the generic record page, once each time the record opens, after the record loads. A class's `statuses` win over it. |
| `setupList` returning `actions`, `bulk_actions` | A class with `header`, `bulkActions` | Still runs on the generic list page. It may return `bulkActions` too. |
| `setupForm`'s `updateField(name, value)` | `updateField({ name: value })` | `updateField(name, value)` and `updateField([names])`, which clears each field, work as on the v16 Lead and Deal pages. `updateField({ name: value })` sets several fields. Each saves the record. After the save, the timeline and linked records reload. When the save fails, the fields get their old values back. A read-only field is not saved. A third argument is ignored, as on v16. |
| The Lead and Deal pages' `data` tab | `details` | Lead and Deal open on the generic record page, whose Details tab is `details`. A link to `#data` opens Details. A script that names `data` in `tabs` or `tabOrder` names no tab. |
| A class script's own `h`, `isPhone` or `crm` | The helpers of the same names | A script that declares one of these names with `const`, `let` or `class` keeps its own, and does not get that helper as a name. `this.h`, `this.isPhone` and `this.crm` still work. v16 did not give these helpers. |

## CRM and desk v2

A later move to desk v2 (`frappe/frontend/SCRIPTING.md` on `desk-v2`) maps one to one:

| CRM | desk v2 |
| --- | --- |
| `class <Doctype> { onRender() { … } }` | `export default { onRefresh(page) { … } }` |
| `this.header = [item]` | `page.header.add(item)`; a `component` item is the same in both |
| `this.tabs.push(tab)` | `page.tabs.add(tab)`; a patch is `page.tabs.update(name, …)`; `condition: false` is `page.tabs.hide(name)` |
| `this.tabOrder = names` | `page.tabs.order(names)` |
| `this.panelSectionOrder = names` | `page.panelSections.order(names)` |
| `this.panelSections = [section]` | `page.panelSections.add(section)`; a replacement is `page.panelSections.update(name, { component })` |
| `this.quickActions = [action]` | `page.quickActions.add(action)` |
| `linkedList: { doctype, fieldname, label, addExisting }` | No equivalent; a tab with its own `component` |
| `this.columns = [{ fieldname, format, component }]` | `page.columns.update(fieldname, …)` |
| `this.rowActions = [{ condition, onClick }]` | `page.rowActions.add({ when, run })` |
| `this.bulkActions = [{ onClick }]` | `page.bulkActions.add({ run })` |
| `this.create = fn` | `page.header.update('new', { run })` |
| `statuses` | No equivalent |
| `record.js`, `list.js` in `frontend/src/doctypes/<dt_slug>/` | `<app>/<module>/doctype/<dt>/frontend/record.js`, `list.js` |
| `CRM Form Script` row | `Client Script` row with view `Record` or `List Page` |

## Backend list hooks

Optional methods on a DocType controller, never whitelisted. `crm/api/list_hooks.py` calls them for `get_list_view`, `get_kanban_view` and the deprecated `crm.api.doc.get_data`. Another app adds them with `extend_doctype_class`. The rules for CRM's API are in [crm/api/CONVENTIONS.md](../../../crm/api/CONVENTIONS.md).

| Hook | Kind | Returns | Where it runs | Notes |
| --- | --- | --- | --- | --- |
| `get_list(query)` | static | `None` (keep the query), or a QueryBuilder query | Every list read of the doctype: list and group by rows, kanban cards, saved card order, the total and per-column counts, and Link column values read from the doctype's own records | Frappe's REST v2 contract. The hook gets the permission-checked query. Add only `where` conditions: no new selected fields, no joins that duplicate rows, no side effects. A query built from scratch skips the permission checks. Any other return throws. Errors come back as `Error in <DocType>.get_list: …`. Frappe v16 and later, not on virtual doctypes |
| `get_additional_list_data(records)` | static | `{name: {key: value}}` | List and group by rows, after `parse_list_data`; kanban cards, after the activity counts. One call per view | CRM always fetches `name`. Each entry merges into its row by name; names not on the page are ignored. A key the row already has (a field, `name` or an `_…_count` key) throws. It cannot drop, reorder or rename rows. Return `{}` to add nothing; any other value that is not a dict throws. Errors come back as `Error in <DocType>.get_additional_list_data: …` |
| `parse_list_data(records)` | static | The records | List and group by rows | Deprecated: use `get_additional_list_data`. Kept for CRM Call Log |
| `default_list_data()` | static | `{"columns": [...], "rows": [...]}` | List columns and fields when the client and the user's standard view send none | Columns are dicts with `key`, `label`, `type` and `width` |
| `default_kanban_settings()` | static | `{"column_field", "title_field", "kanban_fields"}` | Kanban defaults when the view sets none | `kanban_fields` is a JSON list string |
| `get_non_filterable_fields()` | static | Fieldnames | The filter picker leaves these out | CRM Lead uses it for `converted` |

```python
class Project(Document):
	@staticmethod
	def get_list(query):
		project = frappe.qb.DocType("Project")
		return query.where(project.is_active == "Yes")

	@staticmethod
	def get_additional_list_data(records):
		names = [record.name for record in records]
		open_tasks = frappe.get_list("Task", filters={"project": ["in", names], "status": "Open"}, fields=["project", {"COUNT": "*", "as": "count"}], group_by="project")
		return {row.project: {"open_tasks": row.count} for row in open_tasks}
```
