import frappe
from frappe import _
from frappe.database.query import IS_SET_EMPTY_VALUES
from frappe.model import default_fields, get_permitted_fields, no_value_fields
from frappe.model.meta import get_default_df

from crm.api import list_hooks

MAX_CALCULATIONS = 25
COMMON_CALCULATIONS = ("count", "empty", "filled", "percent_filled")
NUMBER_CALCULATIONS = ("sum", "average", "min", "max")
DATE_CALCULATIONS = ("earliest", "latest")
NUMBER_FIELDTYPES = ("Currency", "Int", "Float", "Percent", "Duration")
DATE_FIELDTYPES = ("Date", "Datetime")
AGGREGATES = {
	"sum": "SUM",
	"average": "AVG",
	"min": "MIN",
	"max": "MAX",
	"earliest": "MIN",
	"latest": "MAX",
}


def get_calculation_keys(fieldtype: str) -> tuple[str, ...]:
	"""The calculations a column of this fieldtype offers."""
	if fieldtype in NUMBER_FIELDTYPES:
		return COMMON_CALCULATIONS + NUMBER_CALCULATIONS
	if fieldtype in DATE_FIELDTYPES:
		return COMMON_CALCULATIONS + DATE_CALCULATIONS
	return COMMON_CALCULATIONS


def validate_calculations(doctype: str, calculations: dict) -> dict:
	"""Throw unless each {fieldname: key} names a calculable field and a key its fieldtype offers."""
	if not isinstance(calculations, dict):
		frappe.throw(_("Calculations must map a fieldname to a calculation"))
	if len(calculations) > MAX_CALCULATIONS:
		frappe.throw(
			_("Ask for at most {0} calculations at once, not {1}").format(MAX_CALCULATIONS, len(calculations))
		)
	meta = frappe.get_meta(doctype)
	for fieldname, key in calculations.items():
		field = get_calculation_field(meta, fieldname)
		if key not in get_calculation_keys(field.fieldtype):
			frappe.throw(
				_("{0} is not a calculation for {1} ({2}); use one of {3}").format(
					key, fieldname, field.fieldtype, ", ".join(get_calculation_keys(field.fieldtype))
				)
			)
	return calculations


def get_calculation_field(meta, fieldname):
	"""The docfield of a value field or a standard field such as creation; throws for anything else."""
	field = find_calculation_field(meta, fieldname)
	if not field:
		frappe.throw(_("{0} is not a field of {1} that can be calculated").format(fieldname, meta.name))
	return field


def find_calculation_field(meta, fieldname):
	"""The docfield a calculation can run over, or None."""
	field = meta.get_field(fieldname) if isinstance(fieldname, str) else None
	if not field and fieldname in default_fields:
		field = get_default_df(fieldname)
	if not field or field.fieldtype in no_value_fields or field.get("is_virtual"):
		return None
	return field


def get_valid_calculations(doctype: str, calculations) -> dict:
	"""The {fieldname: key} entries that name a calculable field and a key its fieldtype offers.

	Other entries are dropped, and so is anything past MAX_CALCULATIONS: a stored view keeps
	what still works when a field changes or goes.
	"""
	if not isinstance(calculations, dict):
		return {}
	meta = frappe.get_meta(doctype)
	valid = {}
	for fieldname, key in calculations.items():
		field = find_calculation_field(meta, fieldname)
		if field and key in get_calculation_keys(field.fieldtype) and len(valid) < MAX_CALCULATIONS:
			valid[fieldname] = key
	return valid


def check_field_read_permission(doctype, calculations):
	"""Throw unless the user can read every field: a calculation shows nothing the list would hide."""
	permitted = set(get_permitted_fields(doctype, permission_type="read"))
	for fieldname in calculations:
		if fieldname not in permitted:
			raise frappe.PermissionError(
				_("You do not have permission to read {0} of {1}").format(fieldname, doctype)
			)


def get_calculations(doctype: str, filters: dict, calculations: dict) -> dict:
	"""Compute each {fieldname: key} over every record that matches the filters, in one query.

	The filters are the list's prepared filters; the query goes through the same get_list as the
	list, so permissions, user permissions and the controller's get_list hook apply alike.
	"""
	if not calculations:
		return {}
	validate_calculations(doctype, calculations)
	check_field_read_permission(doctype, calculations)
	meta = frappe.get_meta(doctype)

	fields, aliases = get_aggregate_fields(meta, calculations)
	row = list_hooks.get_list(doctype, filters=filters, fields=fields)[0]
	count = row.record_count or 0
	return {
		fieldname: get_value(key, row.get(aliases.get(fieldname)), count)
		for fieldname, key in calculations.items()
	}


def get_aggregate_fields(meta, calculations):
	"""get_list's aggregate fields plus each field's alias; count is always the first."""
	fields = [{"COUNT": "*", "as": "record_count"}]
	aliases = {}
	for index, (fieldname, key) in enumerate(calculations.items()):
		if key == "count":
			continue
		alias = f"calculation_{index}"
		aliases[fieldname] = alias
		if key in AGGREGATES:
			fields.append({AGGREGATES[key]: fieldname, "as": alias})
		else:
			fields.append({"COUNT": get_filled_value(meta, fieldname), "as": alias})
	return fields, aliases


def get_filled_value(meta, fieldname):
	"""The field, NULL where it holds what the list's "is not set" filter treats as empty."""
	fieldtype = get_calculation_field(meta, fieldname).fieldtype
	empty_value = IS_SET_EMPTY_VALUES.get(fieldtype, "")
	if empty_value is None:
		return fieldname
	literal = empty_value if isinstance(empty_value, int) else f"'{empty_value}'"
	return [{"NULLIF": [fieldname, literal]}]


def get_value(key, value, count):
	if key == "count":
		return count
	if key == "filled":
		return value
	if key == "empty":
		return count - value
	if key == "percent_filled":
		return round(100 * value / count, 1) if count else None
	if key == "sum":
		return value or 0
	return value
