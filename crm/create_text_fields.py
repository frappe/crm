import frappe
from frappe.utils import cint

from crm.api.generic_pages import get_doctype_slugs

# the fields a name typed in the command palette can fill as it is
TEXT_FIELDTYPES = ("Data", "Small Text")
NEW_NAME = "__newname"
DOCTYPE_PROPERTIES = ("title_field", "autoname")
FIELD_PROPERTIES = ("fieldtype", "read_only", "hidden", "fetch_from")
CACHE_KEY = "crm:create_text_fields"


def get_cached_create_text_fields() -> dict[str, str | None]:
	"""`get_create_text_fields` of every doctype that opens in CRM, cached as `get_doctype_slugs` is:
	with the `metadata_version` it was built at, which Frappe resets whenever a DocType, Custom
	Field or Property Setter clears a doctype's cache."""
	metadata_version = frappe.cache.get_value("metadata_version") or frappe.reset_metadata_version()
	cached = frappe.cache.get_value(CACHE_KEY)
	if cached and cached.get("metadata_version") == metadata_version:
		return cached["fields"]
	fields = get_create_text_fields(sorted(set(get_doctype_slugs().values())))
	frappe.cache.set_value(CACHE_KEY, {"metadata_version": metadata_version, "fields": fields})
	return fields


def get_create_text_fields(doctypes: list[str]) -> dict[str, str | None]:
	"""Each doctype's field that a new record's typed name fills, or None.

	A doctype named by prompt takes the name itself (`__newname`). Else it is the first of these the
	user can type into (Data or Small Text, not read only, hidden or fetched): the field the name is
	made from (autoname `field:<fieldname>`), as it must be filled, then the `title_field`.
	Customizations count. Four queries in all, not one DocType meta each.
	"""
	if not doctypes:
		return {}
	setters = _get_property_setters(doctypes)
	doctype_settings = _get_doctype_settings(doctypes, setters)
	candidates = {doctype: _get_candidates(settings) for doctype, settings in doctype_settings.items()}
	fields = _get_fields(doctypes, {field for names in candidates.values() for field in names}, setters)
	return {
		doctype: _create_text_field(doctype, doctype_settings[doctype], names, fields)
		for doctype, names in candidates.items()
	}


def _create_text_field(doctype: str, settings: dict, candidates: list[str], fields: dict) -> str | None:
	if (settings.get("autoname") or "").lower() == "prompt":
		return NEW_NAME
	return next((name for name in candidates if is_text_field(fields.get((doctype, name)))), None)


def is_text_field(field: dict | None) -> bool:
	"""Whether a user can type a name into `field` on a new record."""
	return bool(
		field
		and field.get("fieldtype") in TEXT_FIELDTYPES
		and not cint(field.get("read_only"))
		and not cint(field.get("hidden"))
		and not field.get("fetch_from")
	)


def _get_candidates(settings: dict) -> list[str]:
	"""The name's field (autoname `field:<fieldname>`), then the title field."""
	autoname = settings.get("autoname") or ""
	name_field = autoname[6:] if autoname.startswith("field:") else None
	return [field for field in (name_field, settings.get("title_field")) if field]


def _get_doctype_settings(doctypes: list[str], setters: list) -> dict[str, dict]:
	"""`title_field` and `autoname` per doctype, with their Property Setters applied."""
	rows = frappe.get_all("DocType", filters={"name": ["in", doctypes]}, fields=["name", *DOCTYPE_PROPERTIES])
	settings = {row.name: dict(row) for row in rows}
	for setter in setters:
		if setter.doc_type in settings and setter.doctype_or_field == "DocType":
			settings[setter.doc_type][setter.property] = setter.value
	return settings


def _get_fields(doctypes: list[str], fieldnames: set[str], setters: list) -> dict[tuple[str, str], dict]:
	"""The `fieldnames` fields of `doctypes`, standard and custom, by (doctype, fieldname), with
	their Property Setters applied."""
	if not fieldnames:
		return {}
	standard = _get_field_rows("DocField", "parent", doctypes, fieldnames)
	custom = _get_field_rows("Custom Field", "dt", doctypes, fieldnames)
	fields = {(row.doctype, row.fieldname): dict(row) for row in [*standard, *custom]}
	for setter in setters:
		field = fields.get((setter.doc_type, setter.field_name))
		if field and setter.doctype_or_field == "DocField" and setter.property in FIELD_PROPERTIES:
			field[setter.property] = setter.value
	return fields


def _get_field_rows(table: str, doctype_column: str, doctypes: list[str], fieldnames: set[str]):
	# qb, not get_all: get_all takes longer to build a query on 500 doctypes than to run it
	field = frappe.qb.DocType(table)
	return (
		frappe.qb.from_(field)
		.select(
			field[doctype_column].as_("doctype"), field.fieldname, *(field[name] for name in FIELD_PROPERTIES)
		)
		.where(field[doctype_column].isin(doctypes) & field.fieldname.isin(list(fieldnames)))
		.run(as_dict=True)
	)


def _get_property_setters(doctypes: list[str]):
	return frappe.get_all(
		"Property Setter",
		filters={"doc_type": ["in", doctypes], "property": ["in", [*DOCTYPE_PROPERTIES, *FIELD_PROPERTIES]]},
		fields=["doc_type", "doctype_or_field", "field_name", "property", "value"],
	)
