# Page extensions

A doctype changes its generic list page (`/crm/<slug>`) and generic record page (`/crm/<slug>/<name>`) through one API: CRM's class controller. The runtime is `script.js` (it loads and runs the classes), `scriptSettings.js` (the settings below), `document.js` (record hooks) and `listScript.js` (list hooks). This file lists the page extension settings and the backend list hooks.

## Where a script lives

| Source                                                         | Record page                                                | List page                                 | Kanban cards               | Cards view               | Runs                                            |
| -------------------------------------------------------------- | ---------------------------------------------------------- | ----------------------------------------- | -------------------------- | ------------------------ | ----------------------------------------------- |
| A file CRM bundles                                             | `crm/crm_pages/doctypes/<dt_slug>/record.js` or `record.ts` | `list.js` or `list.ts` in the same folder | `kanban.js` or `kanban.ts` | `cards.js` or `cards.ts` | First                                           |
| A `CRM Form Script` row (`is_standard` for another app's rows) | `view` = `Form`                                            | `view` = `List`                           | `view` = `Kanban`          | None                     | After the bundled file, one row after the other |

`<dt_slug>` is the doctype name in lower case with `_` for spaces, such as `crm_task`. The same folder may hold `views.json`, which says how the doctype's pages show in CRM: `"record": "dialog"` opens its records in a dialog over the page the user is on (CRM Task, CRM Call Log and FCRM Note; see [Records in a dialog](#records-in-a-dialog)); `"views"` lists the view types its list page offers, from `list`, `group_by`, `kanban` and `cards` (without it: `list`, `group_by` and `kanban`, which needs a Select or Link field); and `"default_view"` is the view type the list opens on until the user sets a default view of their own (without it: `list`). FCRM Note has `{ "record": "dialog", "views": ["list", "cards"], "default_view": "cards" }`. `"record"`, `"list"` and `"body"` may also name a page of the app's own that replaces a standard page (see [Replace a page](#replace-a-page)). The checker refuses a view type CRM does not know and a `default_view` that is not in `views`. The pages' addresses live in `crm/api/page_routes.json`, which the server reads to build links. So `page_routes.json` holds the addresses, `views.json` how a doctype's pages show, and `record.js`, `list.js`, `kanban.js` and `cards.js` what each view draws. CRM's own files are page scripts: one `export default { … }` (see [Record page script](#record-page-script), [List page](#list-page), [Kanban cards](#kanban-cards) and [Cards view](#cards-view)). An old file or row exports one class per doctype, named after the doctype with no spaces (`class CRMTask`), and still runs; a row holds the class as text. Another app ships its scripts as standard `CRM Form Script` rows; it builds components with the `h` the controller gets.

A controller gets these helpers on `this`: `call`, `toast`, `createDialog`, `formDialog`, `router`, `socket`, `h`, `throwError`, `getMeta`, and `crm.makePhoneCall` and `crm.openSettings`. A record controller also gets `this.doc`. An old class list controller also gets `this.list` (the list's last response as `data`, and `reload()`). Record and class list controllers also get `this.isPhone`, a read-only ref that is true below 640px, so one script can lay out for both widths.

The settings below are arrays (except `timelineRows`, an object, and `create`). Set them in `onLoad` or `onRender`, or push onto them. A value of the wrong type logs a warning and resets the setting. The setting names are reserved on every controller of that view: a script that keeps its own data in `this.header`, `this.tabOrder` or another setting name gets the setting instead, so rename that member.

## Record page

| Setting             | Item                                                                                                                                                           | What it does                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  |
| ------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `header`            | `{ label, icon, onClick, group, buttonLabel, items }`, `{ label, icon, onClick, primary: true, disabled, tooltip }`, or `{ name, component, props, commands }` | Buttons and menus in the page header. An item with a `component` draws it in the header instead; on a phone, in a row under the record's title. To keep a component off phones, leave it out while `this.isPhone.value` is true. Give a component `commands` to put its actions in the command palette (see [Command palette](#command-palette)). An item with `primary: true` is the record's main action: a solid button after Save, and on a phone at the end of the row under the title; its `tooltip` shows also while it is `disabled`, and the command palette shows it greyed while it is disabled, with the `tooltip` as the reason.                 |
| `statuses`          | A status name                                                                                                                                                  | The options of the `status` Select in the header, in this order. Only names the field has.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    |
| `tabs`              | `{ name, label, icon, component, props, condition, value, linkedList, action }`                                                                                | Adds a tab, or patches a built-in tab of the same `name` (any case). A `condition` that is false hides it. `action` is the `+` at the end of the tab bar while the tab is open (see below).                                                                                                                                                                                                                                                                                                                                                                                                                                                                   |
| `tabOrder`          | A tab name or value                                                                                                                                            | Moves these tabs to the front, in this order. The other tabs keep their order. Unknown names are skipped.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     |
| `panelSections`     | `{ name, label, title, component, props, opened, condition, linkedList, phone, glance, row, icon, action, count, commands }`                                   | A `name` of a Side Panel layout section replaces that section with the component, or with the `linkedList`'s records. Any other name adds a section after the layout's sections. A `condition` that is false drops the section of that `name`, `people`, `connections` and `sla` included. `phone`, `glance` and `row` place it on a phone, where `icon`, `action` and `count` serve its tab (see below).                                                                                                                                                                                                                                                               |
| `panelSectionOrder` | A panel section name                                                                                                                                           | Moves these side panel sections to the front, in this order: a Side Panel layout section's name, a script section's `name`, or `connections`. The other sections keep their order. Unknown names are skipped.                                                                                                                                                                                                                                                                                                                                                                                                                                                 |
| `quickActions`      | `{ key, label, shortLabel, icon, condition, run, component, props }`                                                                                           | Adds an action to the record's quick actions, after Email and before Comment: the side panel's row and its collapsed strip, and the phone's bar. `shortLabel` replaces `label` on the phone's bar, where one line fits; the More sheet, the side panel and the command palette show `label`. `icon` is a `lucide-*` class. A `condition` (a value, or a function the page reads again as the record changes) that is false hides it. A click calls `run`. A `component` draws the action itself in the side panel's row, such as a button that opens a popover; the collapsed strip, the row's `⋯`, the phone's bar and the command palette still call `run`. |
| `activityTabs`      | `calls`, `tasks` or `notes`                                                                                                                                    | Shows these tabs before the record has such rows, to a user who may add one (Calls while calling is on), with their `+` and the side panel's New task and New note. Set it only when the doctype's controller adds those rows to its timeline (`get_additional_activities`), as CRM Lead and CRM Deal do; without it, the tabs show once the timeline has rows.                                                                                                                                                                                                                                                                                               |
| `timelineRows`      | `{ <type>: component }` or `{ <type>: { row, icon } }`                                                                                                         | Draws the timeline's rows of that `type`, in place of CRM's renderer for it (`call`, `note`, `task`, `sla`). `row` gets the props `activity` (the row) and `tab` (the open tab's value), and may emit `changed` to refetch the timeline; `icon`, the gutter icon, gets `activity`. Wrap the components in `markRaw`. A type with no renderer that the timeline does not draw itself shows one line: its author, `data.text` or `data.title`, and its time.                                                                                                                                                                                                    |

On a desktop the side panel shows a Connections section (`connections`) above the layout's sections, unless `panelSectionOrder` moves it: one row per doctype that links to the record, with its count, and a muted row for each doctype the user can create linked to it, after the rows with records. It shows 5 rows, then "Show N more", which shows the rest and becomes "Show less". A click on a row shows its 5 newest records, New and View all; the `+` on a row creates one with the link filled in, as a linkedList tab's New does. A doctype that a script's `linkedList` tab or panel section already lists is left out of the section and the Connections tab. The Connections tab shows only when the section does not: on a phone, or when a script turns the section off with `{ name: 'connections', condition: false }`. The section hides when it has no row.

A record whose `sla_status` is set shows an SLA section (`sla`) at the top of the side panel, under People and above Connections, unless `panelSectionOrder` moves it: the time left to respond, or how long the response took, on a time bar, and the communication status with what set it.

On a computer the side panel's first section is People (`people`): Assigned to and Shared with. It stays first until `panelSectionOrder` names it; a phone shows these as pills under the record's card, and hides them when the section is hidden. A section with `sticky: true` stays at the top of the side panel while the other sections scroll under it: the kept-at-top sections come first, in their order, above the scroll. People and SLA are kept at the top by default; `panelSections.people.sticky: false` lets People scroll with the rest. When the kept-at-top sections take more than about half the panel's height, they scroll with the rest. A phone ignores `sticky`.

On a phone, a panel section with a `component` is a tab named by its `title` or `label`, and the Details sheet shows only fields. A section with `phone: 'glance'` is a row under the record's card instead, at most 2 (the next ones are tabs), in `panelSectionOrder`; SLA is one. Its `glance` component draws the row's content: an icon, a short summary and an end, such as a chevron or a button that stops the click. It gets the same props as `component`; with no `glance`, the row shows the title and a chevron. A tap on the row opens `component` in a sheet headed `title`, else `label`. A `row` component instead draws the whole row and what a tap opens, with the section's `props`, as SLA's row does:

```js
this.panelSections = [
  {
    name: 'next_step',
    title: __('Next step'),
    component: NextStep,
    glance: NextStepRow,
    phone: 'glance',
  },
]
```

A section that is a tab may set its tab's `icon`, its `action` (`{ label, icon, run }`, the `+` at the end of the tab row) and its `count` (a number, or a computed), as the Deal's Contacts section does.

A tab's `action` is `{ label, icon, run }`, a button that calls `run`, or `{ label, icon, items }`, a `+ label` menu of `{ label, icon, run }` items. Activity's `+ New` menu lists the other tabs' one-button actions. An action with `menuItem` (`{ label, icon, run }`) shows that item in Activity's menu in its place, as the WhatsApp tab's Send template shows WhatsApp message there.

The page shows its tabs once the record controllers' `onLoad` and `onRender` finish, so it opens on the tab `tabOrder` puts first. It waits at most 3 seconds; after that the tabs show and a late `tabOrder` still moves them. Keep slow work in those hooks out of the way of the tabs: start it without `await`.

Field overrides (`setFieldProperty`), field change hooks, `onValidate`, `onSave` and the other record hooks work as on the built-in pages. The record header uploads, changes and removes the doctype's `image_field` with no script; an `image_field` with `fetch_from`, such as the Deal's organization logo, it only shows.

A tab, panel section, header or quick action `component` gets the props `doctype`, `docname`, `doc` and `tab` (or `section`, or `action`), then its own `props`. It may `inject('writeRecordEmail')`, a function that opens the record's email composer to an address; it is null on a phone when the doctype takes no email. A header component that changes the record, or what links to it, emits `reload`: the page then reloads the record, its activity, connections and linked lists.

A tab with `linkedList: { doctype, fieldname, label, addExisting }` lists the records of `doctype` whose Link field `fieldname` points to this record. With `childDoctype`, it lists the records of `doctype` with a row of that child table whose `fieldname` points to this record, such as a contact's deals through `{ doctype: 'CRM Deal', childDoctype: 'CRM Contacts', fieldname: 'contact' }`; a record with two such rows shows once, and there is no Add existing. It needs no component. The tab shows the count. While it is open, the page header shows New `label` (`label` is one record's name in English, translated by the page; the doctype when not set), which creates a record with the link filled in (plus `defaults`, an object or a function that may be async and returns one, over it; a `childDoctype` link fills only `defaults`): through the `create` of `doctype`'s list script (see [List page](#list-page)) when it sets one, else through Quick Entry. With `addExisting: true` the button is an Add `label` menu with New and Add existing; Add existing picks a record of `doctype` and sets its `fieldname` to this record, for users who can write `doctype`; a record linked to another one is moved only after the dialog says so. On a phone, the tab's rows read like the list page's phone rows, without the `fieldname` column, and the tab ends in a row in place of the header button: "+ New `label`", "+ Add `label`" (a sheet with New and Add existing), or "Add existing `label`". The list script loads when the tab opens. The list reads through `crm.api.lists.get_list_view`, so the user's permissions apply.

A panel section takes the same `linkedList` in place of a `component`. Its header shows the section's `label` and the count, and a `+` with New and Add existing as the tab's header button has. A list of `Contact` shows contact rows: avatar, name and role. A click on a row opens a card with the contact's primary email and mobile no, where the user copies, emails (when the record takes email), calls (when calling is set up), and edits, adds or deletes values. The row's `⋯` opens the contact or removes it, which clears its `fieldname`. Other doctypes show one line per record: its title and status (or its first list column), which opens it. On a phone the section is a linked tab named by the section's `label`, unless a tab already lists the same `doctype` and `fieldname`.

```js
class CRMOrganization {
  onRender() {
    this.header = [
      {
        label: __('Enrich from website'),
        icon: 'lucide-sparkles',
        onClick: () => this.enrich(),
      },
    ]
    this.tabs = [
      {
        name: 'Deals',
        icon: 'lucide-handshake',
        linkedList: { doctype: 'CRM Deal', fieldname: 'organization' },
      },
      { name: 'Connections', condition: false },
    ]
    this.tabOrder = ['deals', 'contacts']
    this.panelSections = [
      {
        name: 'contacts',
        label: __('Contacts'),
        linkedList: {
          doctype: 'Contact',
          fieldname: 'company_name',
          label: 'Contact',
          addExisting: true,
        },
      },
      {
        name: 'score',
        label: __('Score'),
        component: {
          props: ['doc'],
          setup: (props) => () =>
            this.h('div', { class: 'px-3' }, props.doc.score),
        },
      },
    ]
  }
}
```

## Record page script

A record page runs `crm/crm_pages/doctypes/<dt_slug>/record.js`, then its `CRM Form Script` rows with `view` = `Form`, as page scripts: one `export default { … }` each. The rows run by `priority`, lowest first, then oldest first. When two scripts set the same thing, the one that runs later wins, so a site's row always wins over `record.js`, and of two rows with the same priority the newer one wins. This holds for `order.tabs`, `order.panelSections` and `order.quickActions` too: the later script's names come first, then the earlier scripts' names. `crm.api.customize.get_script_context` (`view: 'Form'`) lists the keys, the properties and what `page` has; `check_script` and `save_script` check a script before it is saved. The settings above become keys: `header`, `quickActions`, `tabs`, `panelSections` and `fields` hold items keyed by name (a quick action's `key` is its name, `condition` is `hidden`, `setFieldProperties` is `fields.<fieldname>`), `statuses` and `activityTabs` are name lists, `tabOrder`, `panelSectionOrder` and `quickActionOrder` are `order.tabs`, `order.panelSections` and `order.quickActions` (built-in actions too), and `timelineRows` is a value.

On a computer, a System Manager arranges a record page for the whole site from `⋯` › Customize › Arrange page, or with a link to the record page that ends in `?mode=arrange` (for example `/crm/deals/<name>?mode=arrange`): drag or move tabs and side panel sections, order and hide quick actions in their Edit list, hide items, show hidden ones again, set a section to start collapsed, and keep a section at the top (its `⋯` › Keep at top, or a drag across the "Stays at top while scrolling" line). The mode keeps `mode=arrange` in the URL while it is open, so a refresh stays in it; for anyone else, or on a phone, the link opens the normal page. Save writes these keys into the site's page script for the doctype (the row that wins on the page, or a new one) with `save_script`: `order.tabs`, `order.panelSections`, `order.quickActions`, `hidden` on `tabs`, `panelSections` and `quickActions` items, and `collapsed` and `sticky` on `panelSections` items. A phone draws the saved tab and section order and hiding. `panelSections.<name>.collapsed: true` starts the section closed; opening it holds for that visit only, and the Side Panel layout's `opened` applies only when no script sets `collapsed`. The Comments tab is off on a computer until a script sets `tabs.comments.hidden: false`, and the side panel's Email quick action until a script sets `quickActions.email.hidden: false` (the phone's bar always has Email). Arrange page refuses to change a key that a script sets with a function or an expression, and says so. A property is a value or a function of `page`, which the page calls again as what it reads changes.

Every user with read on the doctype can also arrange a record page for themselves on a computer, from the same menu entry; the header reads "Deals / Arrange page" for every user. This is the user's own layout: JSON with the layout keys above (`order.*`, and `hidden`, `collapsed`, `sticky` on items), kept in the user's Frappe user settings under `record_layout` for the doctype, and read, saved and removed with `crm.api.record.ui.get_my_page_layout`, `save_my_page_layout` and `reset_my_page_layout`. The server keeps known keys only, takes string names only, and refuses a layout over 20,000 characters. The page loads it once per session with the Form scripts, and it is the last layer: its order wins for the lists it orders (items the team adds later come after the user's ordered ones), and it can show what the team or a default hides (the Comments tab, the Email quick action). An item whose `when` or `hidden` function hides it stays hidden. A team save never changes a user's own layout. A System Manager's Arrange page has "For me" and "For everyone": For me saves their own layout, For everyone shows and saves the team layout without their own. When a user has their own layout, `⋯` (on a phone, the More sheet) has "Reset to team layout". A phone has no Arrange page but draws the user's own layout too, except `sticky`.

| Hook                                                 | What it does                                                                                                                                                                                               |
| ---------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `onOpen(page)`                                       | Runs once when the record opens; load data into `page.state` here.                                                                                                                                         |
| `beforeSave(page)`                                   | Runs before each save. A thrown `Error`, or `page.fields.setError(…)`, stops the save and shows its message.                                                                                               |
| `afterSave(page, changed)`                           | Runs after a save. `changed` holds the fieldnames the save wrote, such as `['status', 'lost_reason']`.                                                                                                     |
| `fields.<fieldname>.onChange(page, value, oldValue)` | Runs when the field changes: on the record page, from its status picker and the command palette, and on a Kanban drop. A table column's is `fields.<table>.<column>.onChange(page, row, value, oldValue)`. |

An `onChange` stops its change by returning `false` (quietly) or by throwing an `Error` (its message shows as an error toast): the old value goes back, so nothing saves it. Setting the old value back yourself works too. A mistake such as a `TypeError` is reported, and the change goes on.

CRM's own files may also set what imports components and app code: `component`, `props`, `commands`, `primary`, `tooltip` and `shortLabel` on header and quick actions; `component`, `props`, `action`, `menuItem` and a component `icon` on tabs; `title`, `component`, `props`, `phone`, `glance`, `count`, `action`, `commands` and a component `icon` on panel sections; `create`, `edit`, `validate`, `onCreate` and `itemPlaceholder` on fields; `timelineRows`; and `body` (see [Records in a dialog](#records-in-a-dialog)). They work as the settings above describe. The checker refuses them in a site script, which `get_script_context` does not tell about them. A field function is a function of `page` that returns the function the field calls: `create: (page) => (value, close) => …`.

A New Lead, Deal or Contact dialog runs the script of the record it creates, so an item that has no place there sets `hidden: (page) => page.isNew`. CRM Lead's status hook asks for a Lost reason:

```js
export default {
  header: {
    convert: {
      label: __('Convert to deal'),
      primary: true,
      hidden: (page) => page.isNew,
      run: (page) => convert(page.doc),
    },
  },
  tabs: { connections: { hidden: true } },
  activityTabs: ['calls', 'tasks', 'notes'],
  order: {
    panelSections: (page) =>
      page.isPhone ? ['sla', 'next_step'] : ['next_step', 'sla'],
  },
  fields: {
    status: {
      async onChange(page, value) {
        if (value !== 'Lost') return
        const reason = await askLostReason()
        if (!reason) return false
        Object.assign(page.doc, reason)
      },
    },
  },
  afterSave(page, changed) {
    if (changed.includes('lead_owner')) reloadAssignees(page.doc.name)
  },
}
```

A site script has no `askLostReason`: it asks with `page.dialog.form({ title, fields })`, which resolves to `null` on Cancel.

## Records in a dialog

A record of a doctype whose `views.json` has `"record": "dialog"` opens in a dialog over the page the user is on, and that page stays as it was. Over its own list it opens at its own address, such as `/crm/tasks/<name>`. Over any other page, that page keeps its URL and the dialog goes in its hash, such as `/crm/deals/<deal>#tasks/<name>`; on a record page the hash also opens the doctype's tab (Calls for a call log). A reload shows the page and the dialog again. A direct load of a record address shows the list first, then the dialog. Closing goes back to the page under it. Copy link, emails, the digest and notifications use the record address. Old `?open=<name>` list links go to the address. The full record page is `<address>/page`, such as `/crm/tasks/<name>/page`; the dialog's `⋯` has Open full page (Cmd or Ctrl for a new tab).

The dialog is the doctype's Quick Entry form with its record script. The header's buttons show in its footer, left of Update, on a computer, and in `⋯` on a phone; the header's menus (`items`), the script's own `quickActions`, Copy link, Edit fields, Open full page and Delete show in `⋯`. It draws no tabs and no side panel: those show only on the full page, and the checker says so (`full_page_only`). Closing with unsaved changes, or a new record with typed values, asks "Discard changes?"; every dialog closes on an outside click or Escape. A save or delete reloads the list or the record timeline under the dialog. Creating a record from a list or a record tab stays where it is and shows a toast with Open. The Create form shows each Select field's default (else its first option) as the server saves it. A kanban card of such a doctype has a `⋯` at its top right, on hover (always on a touch screen), with the dialog's `⋯` items, plus the header's buttons; on a phone it is a sheet that ends with Move to.

CRM's own `record.js` may set `body: { component, data, props }`. The dialog then draws the component in place of its form, with an Edit `<doctype>` item first in `⋯` that shows the form. The dialog never draws the form first: until the record's scripts set the body, it draws the doctype folder's `RecordBodySkeleton.vue` (a component in the body's shape that gets `doc`, null while the record loads), else a plain one. The skeleton ships with the dialog, not with `record.js`, so the first frame already has the body's shape. On a phone the sheet keeps the main button's place while the body or its data loads, if the doctype's last body had one. The list page loads `record.js` of a doctype that opens in a dialog, so a click draws the body at once. `data: { url, params(name), seed(row) }` names a GET method the body draws from. The dialog and the full page load it, once per record for the tab's life: a second open draws at once and refreshes behind, a record dialog's save or delete anywhere reloads it, and a delete forgets it. `params` gives the method's arguments (default `{ name }`). `seed` turns the list row a record was opened from into the part of the answer it can give, so the body draws that part before the method answers. The body gets `data` (the answer, else the seed, else null), `isPartial` (only the seed so far), `failed` and `reload()`, and does not fetch itself. The skeleton draws only while there is no data. The full page draws the body as its first tab, Overview, open by default; Details has only the fields. The body stays mounted on every tab, so its header stays. The component gets its `props` and `doctype`, `name`, `doc`, `edit()` (show the form; on the full page, the Details tab) and `setHeader({ title, subtitle, primary, buttons, menu })`. `title` and `subtitle` replace the dialog's heading, and the full page's title in the breadcrumb and side panel. `primary` (`{ label, icon, onClick, solid }`) is one main button left of `⋯`, with `buttons` before it; `menu` items follow Edit in `⋯` (first in the full page's `⋯`). On a phone the main button (else the first button) is the sheet's full-width footer button, over Cancel (on the full page, the button at the end of the card's row), and the other buttons go to `⋯`. CRM Call Log's body is the call's summary (`doctypes/crm_call_log/CallSummary.vue`): Call back or Call again by the call's type and status (when Twilio or Exotel is set up), Create Lead for a call with no lead or deal, and Add Note, Add Task, Add follow-up task (an unanswered outgoing call) and Download recording in `⋯`.

## Replace a page

An app can draw its own Vue page in place of a doctype's record page, list page, or the form in its record dialog. Name the page in the doctype's `views.json`:

| Key | Value | Replaces |
| --- | --- | --- |
| `record` | a page name | The record page, `/crm/<slug>/<name>`. `"dialog"` is not a page name: it opens records in a dialog, as before. |
| `list` | a page name | The list page, `/crm/<slug>`, for every view type. |
| `body` | a page name | The form in the record dialog, until Edit. Only with `"record": "dialog"`. The full page, `<address>/page`, stays standard. |

```json
{ "record": "doctype-editor", "list": "doctype-board" }
```

Each name is a page file of the same app, beside its `views.json`: `crm_pages/doctypes/<dt_slug>/pages/<name>.js`, CRM's own in `crm/crm_pages/`, another app's in `apps/<app>/<app>/crm_pages/`. The file has one line:

```js
export default { component: () => import('./DoctypeEditor.vue'), title: 'DocType' }
```

The `.vue` file can be anywhere in that app's `crm_pages` folder. `title` (optional) is the browser tab's title while the page shows. Leave it out when the page sets its own. CRM builds the page with its own `vue`, `frappe-ui` and `@/…`, as it builds `record.js`. An app's page reaches the site only after CRM is built again.

The page gets these props, and loads its own data:

| Page | Props |
| --- | --- |
| `record` | `doctype`, `name`, `query` (the URL's query) |
| `list` | `doctype`, `viewType` (`list` when the URL has none), `view` (the saved view's name, else null), `query` |
| `body` | `doctype`, `name` |

The URL, the route name, the breadcrumbs, Recent, Link field jumps and the command palette stay as they are: CRM swaps the page inside its generic record and list pages, the moved built-in ones (Leads, Deals, Contacts, Organizations) too. The dialog keeps its heading (the record's title), `⋯` and Close; `⋯` has Edit `<doctype>`, which shows the form.

`?standard=1` on the URL draws the standard page, such as `/crm/todo/<name>?standard=1`. On a record dialog's address it draws the dialog's standard body, such as `/crm/tasks/<name>?standard=1`; over another page it goes after the hash, such as `#tasks/<name>?standard=1`. `getDoctypeRoute(doctype, name, { standard: true })` builds that address. Open standard page opens it from the command palette and from a right-click on the replaced page where the app's page has no menu of its own; a right-click on an app's body in a record dialog has it too; a list row's or card's menu has it for a record whose page or dialog body is replaced, and a sidebar link's menu for a list that is replaced. Recent keeps the plain address.

When two apps name a page for the same key, the last layer wins: the doctype's owner app first, then the other apps in installed order. The console shows one error that names the app that wins and the apps it ignores. A page file that is missing, or a page that fails to load, also shows the standard page, with an error in the console. The checker refuses a value that is not a page name, `"dialog"` for `list` or `body`, a `body` without `"record": "dialog"`, and a page name with no file beside the `views.json` that names it.

## Command palette

The command palette (⌘K) lists the actions of the open record page in one group named after the doctype, in the page's order: the status and the header, the quick actions and the image, the people, the side panel sections from top to bottom, the tab actions, Go to tab, and the `⋯` menu. An action that is off shows greyed, with the reason at the end of the row; it does not run.

The page makes most commands from data it has already: the status, workflow actions, Submit, Cancel and Amend, Save (with unsaved changes), the header's buttons, the quick actions, Change image, Assign to, Share, each tab's `action` and `menuItem`, each section's `action`, the New and Add existing of a `linkedList`, Remove from `<record>` for a linked contact, the SLA status, Log a call (for a doctype with `calls` in `activityTabs`), Insert email template, and the `⋯` menu with Edit fields. A script adds nothing for these.

A header or panel section `component` draws its own actions, so the page cannot see them. Give its item `commands`, a function that returns the commands:

```js
this.panelSections = [
  {
    name: 'contacts_section',
    component: markRaw(DealContactsSection),
    commands: ({ docname, writeEmail }) => [
      {
        label: __('Set primary contact'),
        icon: 'lucide-star',
        items: () => this.getContactItems(),
      },
    ],
  },
]
```

The page lists a section's `commands` before its `action`; a command with the same title as the `action` replaces it, as the Deal's Add contact step does on a desktop. The function gets `{ doctype, docname, doc, isPhone, writeEmail, reload }`. `writeEmail(address)` opens the record's email composer to an address, and is null when the doctype takes no email. `reload()` reloads the record and what links to it.

A command is `{ label, icon, run }`, or `{ label, icon, items }` for a second step: an array of commands, or a function (it may be async) that returns one. `label` shows as is, so translate it with `__()`. `icon` is a `lucide-*` name. `note` shows at the end of the row. `checked` ticks the row; a ticked row comes first in its step. `disabled: true` greys the row, with `note` as the reason. `alwaysShown: true` keeps the row whatever the user types, after the matches, as the Deal's Create new contact. `keywords` helps the search find it. `run` gets the typed text, such as the new contact's name.

A command must call the same functions that the component calls, so it works also while the section is closed, scrolled away, or on a phone where its tab or sheet is not open. The page reads `commands` each time the palette shows, so it can read the component's data (such as a cached resource) at that time. A `commands` function that throws adds no commands, and logs the error.

`commands` calls CRM's own code, so only CRM's own files (a bundled `record.js`) and class controller rows set it. The checker refuses it in a site page script.

A row whose action has a keyboard shortcut shows its keys at the end (⌘ on a Mac, Ctrl elsewhere; none on a phone), only on a page where the keys work: Save on a record page shows ⌘S. A palette command takes `shortcut: { key, mod, shift, alt }` from `frontend/src/utils/shortcuts.js`, the declaration its key handler reads too. Help › Keyboard shortcuts lists every shortcut by area; `components/CommandPalette/shortcutsList.js` holds the list.

The generic list page lists its New, the header's buttons, Open in Desk, Switch view, the open view's actions, Save view and Discard (with unsaved changes), Filter list, Sort by, Group by or Kanban columns, Edit columns or Kanban settings, Refresh list, and the toolbar's `⋯` items, in a group named after the list. While rows are selected, the bulk bar's actions, `bulkActions` included, come first in a group of their own ("3 selected").

### Keyboard keys of actions and sidebar rows

A header action or a quick action of a page script can have its own key: `shortcut: 'Shift+P'`, Shift and one letter. The key runs the action on the page where the action shows, as a click does. It does not run while the user types, while a dialog or a menu is open, on a phone, or when the user turns off Preferences › Single-key shortcuts. The key shows in the button's tooltip, in the action's palette row, and in Help › Keyboard shortcuts under "This page". The checker refuses a bare letter (CRM keeps letters for its own keys), Shift+X (range select), a key with ⌘ or Ctrl, and two actions of one script with the same key.

```js
export default {
  header: {
    quote: { label: 'Make quote', run: 'my_app.api.make_quote', shortcut: 'Shift+Q' },
  },
}
```

G then a letter opens a sidebar row. A built-in page has its letter (L for Leads). A DocType row takes `"goTo": "P"` from its doctype's `views.json`, so an app or a site that adds the row gets that letter. A row with no letter, or whose letter an earlier row has, takes the first free letter of its label.

### Commands from other apps

Each installed app's `apps/<app>/<app>/crm_pages/commands.js` declares its commands, `page.<app>.<name>(args)` in a page script: `args` (the signature), one `doc` line, `views` (every view when left out) and `run(page, args)`. A command with a `palette` key is also a palette row on every page, on a computer and a phone:

```js
// apps/telephony/telephony/crm_pages/commands.js
export default {
  openDialer: {
    args: '({number?})',
    doc: 'Open the dialer.',
    palette: {
      title: 'Open dialer', // text, 1 to 80 characters; CRM translates it
      group: 'Telephony', // default Commands
      icon: 'phone', // a lucide icon name; default zap
      keywords: 'call dial',
      shortcut: { key: 'j', mod: true, shift: true }, // runs it on every page
      args: { number: '' }, // what run gets; default {}
    },
    run: (page, { number }) => openDialer(number),
  },
}
```

From the palette or its shortcut, `run` gets `null` for `page` and `palette.args`. `views` does not limit a palette row. A shortcut is Shift and one letter (`{ key: 'p', shift: true }`), or Mod, Shift and one letter, and no key CRM or an earlier app uses. CRM keeps a bare letter for its own keys, and refuses Alt. Shift and a letter runs only when the user is not typing and no dialog or menu is open; Mod, Shift and a letter also runs while typing. Help › Keyboard shortcuts lists it under its group. The palette shows the title and the group as text. One app adds at most 10 rows. A `palette` that breaks a rule leaves its command out of the palette and logs why to the console; a commands.js that fails to load leaves its app out. The rows load once per session, after CRM starts; a run joins Recent.

## List page

A doctype's list page runs `crm/crm_pages/doctypes/<dt_slug>/list.js` (or `list.ts`), then its `CRM Form Script` rows with `view` = `List`. The rows run by `priority`, lowest first, then oldest first. Each is a page script: one `export default { … }` with no imports. `crm.api.customize.get_script_context` (`view: 'List'`) lists the keys, the properties, what `page` has, the fields a row loads and each Select field's options (`row.options`, the keys a column's `badge`, `icon` or `tooltip` map takes); `check_script` and `save_script` check a script before it is saved.

Every key except `emptyState`, `create`, `fetch`, `rowTitle`, `bulkEdit`, `import`, `pageFilterLabel` and `autoReload` holds items keyed by name; for those, the last script that sets one wins. An item of the same name in a later script wins, property by property. Scripts only add: the page's own buttons and actions cannot be changed or hidden, except that `bulkEdit` and `import` turn some off. A property is a value or a function, which the page calls again as what it reads changes.

| Key            | Item                                                                                                     | What it does                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             |
| -------------- | -------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `header`       | `{ label, icon, hidden, confirm, input, run, items }`                                                    | Buttons and menus in the page header. `hidden` is a value or `(page) => …`.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              |
| `rowActions`   | `{ label, icon, hidden(page, row), confirm, input, run(page, row, values) }`                             | A row's `⋯` and right-click menu, and the phone row's actions. A `hidden` that throws hides the action on that row.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      |
| `bulkActions`  | `{ label, icon, hidden, confirm, input, run(page, names, values) }`                                      | Actions on the selected rows, after the built-in ones. `names` are the selected rows' names.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             |
| `columns`      | Keyed by fieldname: `{ format(value, row), badge, icon, tooltip, render(h, { row, value }), component }` | How a shown column's cells draw. `format` returns the text. `badge` draws the text in a badge of a colour (`gray`, `blue`, `green`, `orange`, `red`): a map `{ <value>: colour }` or `(value, row) => colour`. `icon` puts an icon before the text: a `lucide-*` class or one of CRM's own icons (`crm-priority-low`, `crm-priority-medium`, `crm-priority-high`, `crm-task-backlog`, `crm-task-todo`, `crm-task-in-progress`, `crm-task-done`, `crm-task-canceled`), as one name, a map `{ <value>: name }` or `(value, row) => name`. `tooltip` is the text shown on hover, set the same three ways. A Phone or Email column keeps its call or email button before a `format`ted text; `fieldActions` (`false`, or `(value, row) => …`) hides it, such as on the user's own number. The checker warns about a map key that is not an option of the column's Select field (`unknown_option`). `render` draws the cell with Vue's `h`. `component` (props `row`, `value`, `column`) works in CRM's own files only, which import it. A column never adds, hides or moves columns: the view settings do that. The phone list shows `format`'s text, and the status badge shows the status column's `icon`. |
| `switches`     | `{ label, icon, filters, default }`                                                                      | A switch in the list's `⋯` menu (a phone's `⋯` sheet). While it is on, its `filters` (a filter dict on the doctype's fields, such as `{ converted: 0 }`) go to the server with the user's filters, for the list, kanban, count, Breakdown and export. They show no chip and are never saved in a view or put in the URL; a user's own filter on the same field wins. `default` is its state until the user flips it; each user's choice is kept in their Frappe user settings for the doctype (key `crm_list_switches`).                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 |
| `emptyState`   | `{ title, description, docsLink, icon }`                                                                 | The empty list's text, a Documentation button, and its icon (a `lucide-*` name; a component in CRM's own files). Without it the page shows "No <doctype> yet" and the doctype's description.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             |
| `create`       | `(page, values) => …`, or `{ component, props }` in CRM's own files                                      | Replaces Quick Entry for the Create button, the empty state, the kanban `+` and the New of a record's `linkedList` tab that lists this doctype. `values` holds the defaults, such as the kanban column's value or the linked tab's link. The linked tab reloads its list when the function's promise resolves, or when the dialog closes. A component gets `v-model` (open) and `defaults`. The command palette's Create Lead and Create Deal open the list page, then its `create`.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     |
| `fetch`        | Fieldnames                                                                                               | Fields every row (and kanban card) loads besides its columns, for `row.<field>` reads.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   |
| `rowTitle`     | `(row) => text`                                                                                          | A row's title where the list shows one title per row, as a phone row does. Else the title field's value (as its column's `format` shows it), else the name. A function that throws, or returns nothing, leaves the row's own title. CRM Call Log titles its rows by the other party, not the call's ID.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  |
| `bulkEdit`     | `false`                                                                                                  | Takes Edit, Assign To and Clear Assignment out of the selection bar and the phone selection sheet. Export, Delete and `bulkActions` stay. Data Import uses it: an import has nothing to edit in bulk.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    |
| `import`       | `false`                                                                                                  | Hides Import in the toolbar's More menu, the empty state and the phone header's `⋯`. Data Import uses it, so the list never offers to import imports.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    |
| `pageFilterLabel` | `(filters) => text`                                                                                      | The chip's text when a link brings its own filters as JSON in the URL (`filters`, as Connections View all does). `filters` is that filter dict. Text that is empty, or a function that throws, keeps "Linked to …". Brief and import chips keep their own text. Data Import's wizard links to its list with the record type and `Pending`, and the chip reads "Pending · Leads".                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         |
| `autoReload`   | `{ seconds, when(row) }`                                                                                 | Reloads the list every `seconds` (2 to 3600) while a shown row passes `when(row)` and the browser tab is visible. A tick waits while a load runs. `when` reads only the row's loaded fields, so add the ones it needs to `fetch`. Data Import reloads every 5 seconds while a row is In Progress.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       |
| `onOpen(page)` | Handler                                                                                                  | Runs once when the page opens, before the list first loads; load data into `page.state` here.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            |

`run` is a function, or a whitelisted method path. A path is called with `{ doctype }` (`header`), `{ doctype, name }` (`rowActions`) or `{ doctype, names }` (`bulkActions`), plus the `input` values, and then the list reloads. With `confirm`, the user confirms first; with `input` (a list of fields), a dialog asks for the values first.

`page` on a list has `selection` (the selected rows' names), `doctype`, `isPhone`, `user` and `state`, and the commands `call`, `toast.success`, `toast.error`, `toast.info`, `dialog.confirm`, `dialog.form`, `reload`, `open`, `create` and `openUrl`. A record page's `doc`, `save` or `tabs` does nothing here: the checker refuses it.

A `row` holds only the fields the list loads: `name`, the title and image fields, `docstatus` on a submittable doctype, `fetch`, and the shown column's own field in a column function. A list with no columns of its own shows the site-default CRM View Settings row (standard, with no user), else the meta's columns. The user's columns change from user to user, and an admin can change the site-default row, so a script cannot count on them. The checker refuses a `row.<field>` read of any other field and names the field to add to `fetch`.

A link to the list page may bring filters of its own in the URL: Home's Brief records (`brief`, `brief_list`, …), one Data Import's records (`import`, `import_field`, …), or a record's linked records from Connections View all (`filters` as JSON, `linked_to` for the chip). The page applies them with the user's filters and shows one chip, such as "From today's brief", whose × clears them. They are never saved in a view. A list script's `pageFilterLabel` may name a link's `filters` on the chip.

```js
export default {
  header: {
    import_leads: {
      label: __('Import'),
      icon: 'lucide-upload',
      run: (page) => page.openUrl('/app/data-import/new'),
    },
  },
  rowActions: {
    open_website: {
      label: __('Open website'),
      icon: 'lucide-external-link',
      hidden: (page, row) => !row.website,
      run: (page, row) => page.openUrl(row.website),
    },
  },
  bulkActions: {
    enrich: {
      label: __('Enrich'),
      confirm: __('Enrich the selected organizations?'),
      run: 'my_app.api.enrich',
    },
  },
  columns: {
    website: { format: (value) => (value ? new URL(value).host : '') },
    status: { badge: { Open: 'blue', Won: 'green', Lost: 'red' } },
  },
  switches: {
    hide_closed: {
      label: __('Hide closed'),
      icon: 'lucide-eye-off',
      filters: { status: ['not in', ['Won', 'Lost']] },
      default: true,
    },
  },
  fetch: ['website'],
  create: async (page, values) => {
    const fields = [
      {
        fieldname: 'organization_name',
        fieldtype: 'Data',
        label: __('Name'),
        reqd: 1,
      },
    ]
    const doc = await page.dialog.form({
      title: __('New organization'),
      fields,
      defaults: values,
    })
    if (!doc) return
    await page.call('frappe.client.insert', {
      doc: { doctype: 'CRM Organization', ...doc },
    })
    page.reload()
  },
}
```

A card dropped on another kanban column runs as the record page's status picker does: the record scripts' hook for the column field (`fields.<field>.onChange`, or a class's `<field>()`), then the record's save with what the hook set, through `beforeSave` and `afterSave`, with no success toast. A hook that stops the change (a Lost status asks for a reason, and Cancel stops it), a `beforeSave` that stops the save, or a failed save puts the card back.

## Kanban cards

A doctype's kanban cards run `crm/crm_pages/doctypes/<dt_slug>/kanban.js` (or `kanban.ts`), then its `CRM Form Script` rows with `view` = `Kanban`. A Kanban row must be a page script: saving a class or `setupList` there fails. The board's New, header and bulk actions, and `fetch`, come from the List page script; a List script's `columns` never change a card.

| Key           | Item                                                                                                     | What it does                                                                                                                                                                                 |
| ------------- | -------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `columns`     | Keyed by fieldname: `{ format(value, row), badge, icon, tooltip, render(h, { row, value }), component }` | How a card field draws, as the List page's `columns` draw a cell.                                                                                                                            |
| `counts`      | `'emails'`, `'comments'`, `'notes'`, `'tasks'`                                                           | The activity counts at the foot of a card, in this order. Without it, a card counts its emails (for a doctype that takes email) and its comments.                                            |
| `cardActions` | `'note'`, `'task'`, `'call'`                                                                             | What a card's `+` adds, in this order: a note, a task, or a call (with calling on and a phone number on the card). Without it, a card has no `+`. With `counts: []` too, a card has no foot. |

A Kanban script has no handlers and no `page`: its functions get only `(value, row)`. A card's `row` has the list's default fields, the List page script's `fetch`, the title field, the card fields and the counts (`_email_count`, `_comment_count`, `_task_count`, `_note_count`). A card shows the record page's status dot, except on a board split by that status; there each column's dot takes the status's colour until the user picks one.

```js
export default {
  columns: {
    website: { format: (value) => (value ? new URL(value).host : '') },
  },
  counts: ['emails', 'comments', 'notes', 'tasks'],
  cardActions: ['note', 'task', 'call'],
}
```

## Cards view

A list page whose `views.json` lists `cards` has a Cards view: an even grid of cards, columns at least 16rem wide, each card as tall as its content; on a phone one column. `crm/crm_pages/doctypes/<dt_slug>/cards.js` (or `cards.ts`) says what a card shows. It is CRM's own file: there is no `CRM Form Script` row and no setting per user. `crm.api.customize.check_script` checks a draft with `view` = `Cards`; `save_script` does not take it.

| Key         | Value                | What it does                                                                                                                                             |
| ----------- | -------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `title`     | A fieldname          | The card's first line. Without it, the title field, else the name.                                                                                       |
| `subtitle`  | A fieldname          | The line under the title, left out when empty. A Link or Dynamic Link shows the linked record's title with its doctype's icon, as a link to that record. |
| `body`      | A fieldname          | A Text Editor, Text, Small Text or Long Text field, as plain lines: list bullets and numbers stay, bold and headings do not.                             |
| `bodyLines` | A number from 1 to 6 | The body's lines before an ellipsis. Without it, 3.                                                                                                      |
| `footer`    | Up to 2 fieldnames   | The bottom line, left and right, drawn as the list draws the field: a user as avatar and name, a date as "2 hours ago" with the exact time on hover.     |
| `columns`   | Keyed by fieldname   | `{ format(value, row), badge, icon, tooltip }` for the title, subtitle or a footer field, as the List page's `columns` draw a cell.                      |

There is no actions key. A card's `⋯` and its right-click menu have Open, Open full page (a record that opens in a dialog), Copy link, the List page script's `rowActions`, then Delete. A checkbox shows beside `⋯` on hover; with a card selected, a click on a card selects it, and the List view's bulk bar shows, with the List page script's `bulkActions`. On a phone `⋯` always shows, and Select is in the header's `⋯`. New, the header, the empty state and `fetch` come from the List page script. A Cards view offers page sizes 20, 50 and 100.

The checker refuses a field the doctype does not have, a `body` that is not one of the text types, a `bodyLines` outside 1 to 6 and a `footer` of more than 2 fields. A card's `row` has the name, the title field and the fields cards.js names (a Dynamic Link's doctype field too), and the List page script's `fetch`. The rows come from `crm.api.lists.get_list_view` with `view_type: "cards"` and `fields`; its `link_titles` has the titles of Link and Dynamic Link values.

```js
// crm/crm_pages/doctypes/fcrm_note/cards.js
export default {
  title: 'title',
  subtitle: 'reference_docname',
  body: 'content',
  bodyLines: 3,
  footer: ['owner', 'modified'],
}
```

## Old names and old scripts

| Old                                                                                                                                                                                                         | New                                                                      | What happens                                                                                                                                                                                                                                                                                                                                                                                  |
| ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| CRM's own `record.js` classes (`class CRMLead extends SalesRecord`, …)                                                                                                                                      | `export default { … }` page scripts                                      | CRM's files moved; `salesRecord.js` is a module the Lead and Deal files spread. A site's class or `setupForm` row still runs, after the bundled file, and logs a deprecation warning once per script. Its items and the bundled items show together.                                                                                                                                          |
| `this.actions`                                                                                                                                                                                              | `this.header`                                                            | Works, and logs a deprecation warning once per script. Its items show after the `header` items. It is a list of its own, which every controller of the page shares, as on v16: assigning it cannot remove the bundled header items, such as a lead's Convert to deal.                                                                                                                         |
| `frontend/src/doctypes/<dt_slug>/form.js`                                                                                                                                                                 | `record.js`                                                              | Renamed; the `CRM Form Script.view` value `Form` stays.                                                                                                                                                                                                                                                                                                                                       |
| `setupForm` returning `actions`, `statuses`                                                                                                                                                                 | A class with `header`, `statuses`                                        | Still runs on the generic record page, once each time the record opens, after the record loads. A class's `statuses` win over it.                                                                                                                                                                                                                                                             |
| A class list script (`class <Doctype> { onRender() { this.columns = … } }`, with `header`, `columns`, `rowActions` (`condition`, `onClick`), `bulkActions` (`onClick`), `create`, `switches`, `emptyState`) | A List page script: `export default { … }` (see [List page](#list-page)) | Still runs on the generic list page, before the page scripts, and logs a deprecation warning once per script (not for CRM's own files or another app's standard rows). Its items and a page script's items show together.                                                                                                                                                                     |
| `setupList` returning `actions`, `bulk_actions`                                                                                                                                                             | A List page script's `header`, `bulkActions`                             | Still runs on the generic list page, and logs a deprecation warning once per script. It may return `bulkActions` too.                                                                                                                                                                                                                                                                         |
| A class `kanban.js` with `columns`, `counts`, `activityTabs`                                                                                                                                                | A Kanban page script with `columns`, `counts`, `cardActions`             | A bundled class file still runs; its `activityTabs` (`calls`, `tasks`, `notes`) picks the card's `+` actions when no page script sets `cardActions`. A `CRM Form Script` row with `view` = `Kanban` must be a page script.                                                                                                                                                                    |
| `setupForm`'s `updateField(name, value)`                                                                                                                                                                    | `updateField({ name: value })`                                           | `updateField(name, value)` and `updateField([names])`, which clears each field, work as on the v16 Lead and Deal pages. `updateField({ name: value })` sets several fields. Each saves the record. After the save, the timeline and linked records reload. When the save fails, the fields get their old values back. A read-only field is not saved. A third argument is ignored, as on v16. |
| The Lead and Deal pages' `data` tab                                                                                                                                                                         | `details`                                                                | Lead and Deal open on the generic record page, whose Details tab is `details`. A link to `#data` opens Details. A script that names `data` in `tabs` or `tabOrder` names no tab.                                                                                                                                                                                                              |
| A class script's own `h`, `isPhone` or `crm`                                                                                                                                                                | The helpers of the same names                                            | A script that declares one of these names with `const`, `let` or `class` keeps its own, and does not get that helper as a name. `this.h`, `this.isPhone` and `this.crm` still work. v16 did not give these helpers.                                                                                                                                                                           |

## CRM and desk v2

A later move to desk v2 (`frappe/frontend/SCRIPTING.md` on `desk-v2`) maps one to one:

| CRM                                                          | desk v2                                                                                                    |
| ------------------------------------------------------------ | ---------------------------------------------------------------------------------------------------------- |
| `class <Doctype> { onRender() { … } }`                       | `export default { onRefresh(page) { … } }`                                                                 |
| `this.header = [item]`                                       | `page.header.add(item)`; a `component` item is the same in both                                            |
| `this.tabs.push(tab)`                                        | `page.tabs.add(tab)`; a patch is `page.tabs.update(name, …)`; `condition: false` is `page.tabs.hide(name)` |
| `this.tabOrder = names`                                      | `page.tabs.order(names)`                                                                                   |
| `this.panelSectionOrder = names`                             | `page.panelSections.order(names)`                                                                          |
| `this.panelSections = [section]`                             | `page.panelSections.add(section)`; a replacement is `page.panelSections.update(name, { component })`       |
| `this.quickActions = [action]`                               | `page.quickActions.add(action)`                                                                            |
| `linkedList: { doctype, fieldname, label, addExisting }`     | No equivalent; a tab with its own `component`                                                              |
| `columns: { <fieldname>: { format, render } }`               | `page.columns.update(fieldname, …)`                                                                        |
| `rowActions: { <name>: { hidden, run } }`                    | `page.rowActions.add({ when, run })`                                                                       |
| `bulkActions: { <name>: { run } }`                           | `page.bulkActions.add({ run })`                                                                            |
| `create: (page, values) => …`                                | `page.header.update('new', { run })`                                                                       |
| `statuses`                                                   | No equivalent                                                                                              |
| `record.js`, `list.js` in `crm/crm_pages/doctypes/<dt_slug>/` | `<app>/<module>/doctype/<dt>/frontend/record.js`, `list.js`                                                |
| `views.json` `{ "record": "dialog" }`                        | `pages.json` `{ "record": { "page": "dialog" } }`                                                          |
| `views.json` `{ "record": "<page>", "list": "<page>" }`      | `pages.json` `{ "record": "<page>", "list": "<page>" }`                                                    |
| `CRM Form Script` row                                        | `Client Script` row with view `Record` or `List Page`                                                      |

## Backend list hooks

Optional methods on a DocType controller, never whitelisted. `crm/api/lists/hooks.py` calls them for `get_list_view`, `get_kanban_view` and the deprecated `crm.api.doc.get_data`. Another app adds them with `extend_doctype_class`. The rules for CRM's API are in [crm/api/CONVENTIONS.md](../../../crm/api/CONVENTIONS.md).

| Hook                                | Kind   | Returns                                            | Where it runs                                                                                                                                                                       | Notes                                                                                                                                                                                                                                                                                                                                                              |
| ----------------------------------- | ------ | -------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `get_list(query)`                   | static | `None` (keep the query), or a QueryBuilder query   | Every list read of the doctype: list and group by rows, kanban cards, saved card order, the total and per-column counts, and Link column values read from the doctype's own records | Frappe's REST v2 contract. The hook gets the permission-checked query. Add only `where` conditions: no new selected fields, no joins that duplicate rows, no side effects. A query built from scratch skips the permission checks. Any other return throws. Errors come back as `Error in <DocType>.get_list: …`. Frappe v16 and later, not on virtual doctypes    |
| `get_additional_list_data(records)` | static | `{name: {key: value}}`                             | List and group by rows, after `parse_list_data`; kanban cards, after the activity counts. One call per view                                                                         | CRM always fetches `name`. Each entry merges into its row by name; names not on the page are ignored. A key the row already has (a field, `name` or an `_…_count` key) throws. It cannot drop, reorder or rename rows. Return `{}` to add nothing; any other value that is not a dict throws. Errors come back as `Error in <DocType>.get_additional_list_data: …` |
| `parse_list_data(records)`          | static | The records                                        | List and group by rows                                                                                                                                                              | Deprecated: use `get_additional_list_data`. No CRM doctype uses it                                                                                                                                                                                                                                                                                                 |
| `default_kanban_settings()`         | static | `{"column_field", "title_field", "kanban_fields"}` | Kanban defaults when the view sets none                                                                                                                                             | `kanban_fields` is a JSON list string                                                                                                                                                                                                                                                                                                                              |
| `get_non_filterable_fields()`       | static | Fieldnames                                         | The filter picker leaves these out                                                                                                                                                  | CRM Lead uses it for `converted`                                                                                                                                                                                                                                                                                                                                   |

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
