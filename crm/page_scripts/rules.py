STORED_SETTING = "No script for a stored setting (a field always required or hidden, a layout's fields, a saved list view, the sidebar): use the normal APIs."
ONE_EXPORT = "A script is one `export default {...}`: no imports, no class."
KEYED_ITEMS = "Items are keyed by name: a builtin name changes that item, another key adds one. Names: lower case and _."
PAGE_PROPERTY = "A property is a value or a function of page: hidden: (page) => page.doc.status === 'Lost'."
HANDLERS = "Behaviour goes in handlers. A condition goes on the item, not in a handler."
TABLE_ROWS = "A value derived from table rows (a total) is kept in the table's onRowAdd and onRowRemove as well as in a column's onChange."
RUN_PATH = (
	"run is a method path (called with args(page, values), else {doctype, name} plus the input or form values, "
	"then reload) or a function."
)
SERVER_METHOD = "page.call and run take a whitelisted method path or the name of an enabled API Server Script (apiServerScripts)."
APP_COMMANDS = "page.<app>.<name>({args}) is an installed app's frontend command, not a backend API."
UI_ONLY = "defaults, beforeRun, afterRun run in the browser only; a rule for every caller goes in a DocType Event Server Script."
CHANGE_SCRIPT = "Change script.script when the page has one, else write a new one. Leave standard and class scripts alone."
SAVE_ONCE = "Call crm.api.customize.save_script {doctype, view, script} once: it checks first and saves nothing when a problem has level error. Fix the problems and call it again."
ROW_PROPERTY = (
	"A property is a value or a function: a row action's (page, row), a column's (value, row). row has only the "
	"loaded fields and fetch: add each other field a function reads to fetch."
)
LIST_RUN_PATH = (
	"run is a method path (header: {doctype}; rowActions: {doctype, name}; bulkActions: {doctype, names}; "
	"plus the input or form values, or args(page, values), then the list reloads) or a function."
)
CARD_PROPERTY = (
	"A column's functions get (value, row); row has the loaded fields and the List page script's fetch."
)
DIALOG_NOTE = (
	"dialog: a record opens in a dialog over the page, which draws fields, header (buttons in its footer, "
	"items lists in its ... menu) and quickActions (in ...). Its full page (<record address>/page) draws "
	"tabs and panelSections too."
)
KANBAN_FROM_LIST = "New, the header, row and bulk actions of a board come from the List page script."
CARDS_FILE = (
	"A Cards script is CRM's own cards.js beside the doctype's list.js; save_script does not take it. "
	"Every key is a fieldname or a number."
)
CARDS_FROM_LIST = (
	"A card's menu and the bulk actions come from the List page script's rowActions and bulkActions; "
	"the view types from views.json."
)

SCRIPT_RULES = [
	STORED_SETTING,
	ONE_EXPORT,
	KEYED_ITEMS,
	PAGE_PROPERTY,
	HANDLERS,
	TABLE_ROWS,
	RUN_PATH,
	SERVER_METHOD,
	APP_COMMANDS,
	UI_ONLY,
	CHANGE_SCRIPT,
	SAVE_ONCE,
]
VIEW_RULES = {
	"Form": SCRIPT_RULES,
	"List": [
		STORED_SETTING,
		ONE_EXPORT,
		KEYED_ITEMS,
		ROW_PROPERTY,
		HANDLERS,
		LIST_RUN_PATH,
		SERVER_METHOD,
		APP_COMMANDS,
		UI_ONLY,
		CHANGE_SCRIPT,
		SAVE_ONCE,
	],
	"Kanban": [STORED_SETTING, ONE_EXPORT, CARD_PROPERTY, KANBAN_FROM_LIST, CHANGE_SCRIPT, SAVE_ONCE],
	"Cards": [CARDS_FILE, ONE_EXPORT, CARD_PROPERTY, CARDS_FROM_LIST],
}
