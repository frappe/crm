SCRIPT_RULES = [
	"No script for a stored setting (a field always required or hidden, a layout's fields, a saved list view, the sidebar): use the normal APIs.",
	"A script is one `export default {...}`: no imports, no class.",
	"Items are keyed by name: a builtin name changes that item, another key adds one. Names: lower case and _.",
	"A property is a value or a function of page: hidden: (page) => page.doc.status === 'Lost'.",
	"Behaviour goes in handlers. A condition goes on the item, not in a handler.",
	"A value derived from table rows (a total) is kept in the table's onRowAdd and onRowRemove as well as in a column's onChange.",
	"run is a method path (called with {doctype, name} plus the input values, then reload) or a function.",
	"Change script.script when the page has one, else write a new one. Leave standard and class scripts alone.",
	"Call crm.api.scripts.save_script {doctype, view, script} once: it checks first and saves nothing when a problem has level error. Fix the problems and call it again.",
]
