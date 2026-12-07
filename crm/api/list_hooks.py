import frappe
from frappe import _
from frappe.model.document import get_controller
from frappe.model.utils import is_virtual_doctype

from crm.utils import is_frappe_version


def get_list(doctype, **kwargs):
	"""Run frappe.get_list with the controller's static get_list(query) hook applied.

	Frappe < 16 and virtual doctypes skip the hook: there run=False gives SQL, or the
	virtual controller lists its own records.
	"""
	if not has_get_list_hook(doctype):
		return frappe.get_list(doctype, **kwargs)
	query = frappe.get_list(doctype, run=False, **kwargs)
	return apply_controller_get_list(doctype, query).run(as_dict=True)


def get_list_query(doctype, **kwargs):
	"""The permission-checked frappe.get_list query, passed through the controller's get_list(query) hook.

	For building on the query, such as grouping its records; virtual doctypes have no query.
	"""
	if is_virtual_doctype(doctype):
		frappe.throw(_("{0} is a virtual DocType: it has no query to group").format(_(doctype)))
	return apply_controller_get_list(doctype, frappe.get_list(doctype, run=False, **kwargs))


def has_get_list_hook(doctype):
	return (
		is_frappe_version("16", above=True)
		and not is_virtual_doctype(doctype)
		and hasattr(get_controller(doctype), "get_list")
	)


def apply_controller_get_list(doctype, query):
	"""Pass the query through the controller's static get_list(query) hook.

	A copy of the hook call in Frappe's REST v2 `document_list`. Delete it once Frappe exposes one.
	"""
	controller = get_controller(doctype)
	if hasattr(controller, "get_list"):
		try:
			return_value = controller.get_list(query)

			if return_value is not None:
				# Validate that the returned value has a run method (is a QueryBuilder-like object)
				if not hasattr(return_value, "run"):
					frappe.throw(
						_(
							"Custom get_list method for {0} must return a QueryBuilder object or None, got {1}"
						).format(doctype, type(return_value).__name__)
					)

				query = return_value

		except Exception as e:
			frappe.throw(_("Error in {0}.get_list: {1}").format(doctype, str(e) or type(e).__name__))

	return query


def add_additional_list_data(doctype, records):
	"""Merge the controller's get_additional_list_data(records) into the records, by name.

	Entries for names not in `records` are ignored. A key a record already has throws.
	"""
	controller = get_controller(doctype)
	if not records or not hasattr(controller, "get_additional_list_data"):
		return records

	additional_data = get_additional_list_data(doctype, controller, records)
	for record in records:
		values = additional_data.get(record.get("name"))
		if not values:
			continue
		if clashing_keys := values.keys() & record.keys():
			frappe.throw(
				_("{0}.get_additional_list_data cannot set {1}: the list row already has it").format(
					doctype, ", ".join(sorted(clashing_keys))
				)
			)
		record.update(values)
	return records


def get_additional_list_data(doctype, controller, records):
	"""The controller hook's {name: {key: value}}, with errors that name the doctype and the hook."""
	try:
		additional_data = controller.get_additional_list_data(records)
	except Exception as e:
		frappe.throw(
			_("Error in {0}.get_additional_list_data: {1}").format(doctype, str(e) or type(e).__name__)
		)

	if not isinstance(additional_data, dict) or not all(
		isinstance(values, dict) for values in additional_data.values()
	):
		frappe.throw(
			_("{0}.get_additional_list_data must return a dict of dicts by name, got {1}").format(
				doctype, type(additional_data).__name__
			)
		)
	return additional_data


def add_name_field(doctype, fields):
	"""Fetch name when the controller adds list data, so each entry finds its row."""
	if "name" not in fields and hasattr(get_controller(doctype), "get_additional_list_data"):
		fields.append("name")


def get_exchange_rate_field(doctype):
	"""The field the controller's static get_exchange_rate_field() names, or None without the hook.

	Each record's Currency values times this field give the base currency (FCRM Settings).
	"""
	controller = get_controller(doctype)
	if not hasattr(controller, "get_exchange_rate_field"):
		return None
	try:
		fieldname = controller.get_exchange_rate_field()
	except Exception as e:
		frappe.throw(
			_("Error in {0}.get_exchange_rate_field: {1}").format(doctype, str(e) or type(e).__name__)
		)

	field = frappe.get_meta(doctype).get_field(fieldname) if isinstance(fieldname, str) else None
	if not field or field.fieldtype not in ("Float", "Currency"):
		frappe.throw(
			_("{0}.get_exchange_rate_field must return a Float field of {0}, got {1}").format(
				doctype, fieldname
			)
		)
	return fieldname
