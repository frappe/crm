import frappe
from frappe.model.document import Document
from frappe.query_builder import JoinType
from frappe.utils import now_datetime
from frappe.utils.safe_exec import expression_safe_globals
from pypika import Criterion

# these read files or other users' records, which a condition's author may not be allowed to
UNSAFE_CONDITION_UTILS = (
	"get_user_info_for_avatar",
	"image_to_base64",
	"pdf_to_base64",
	"get_thumbnail_base64_for_image",
	"get_image_thumbnail_uri",
	"evaluate_filters",
	"map_trackers",
	"parse_and_map_trackers_from_url",
	"add_trackers_to_url",
)


def get_sla(doc: Document) -> Document:
	"""
	Get Service Level Agreement for `doc`

	:param doc: Lead/Deal to use
	:return: Applicable SLA
	"""
	SLA = frappe.qb.DocType("CRM Service Level Agreement")
	Priority = frappe.qb.DocType("CRM Service Level Priority")
	now = now_datetime()
	priority = doc.communication_status
	q = (
		frappe.qb.from_(SLA)
		.select(SLA.name, SLA.condition, SLA.default)
		.where(SLA.apply_on == doc.doctype)
		.where(SLA.enabled)
		.where(Criterion.any([SLA.start_date.isnull(), SLA.start_date <= now]))
		.where(Criterion.any([SLA.end_date.isnull(), SLA.end_date >= now]))
	)
	if priority:
		q = (
			q.join(Priority, JoinType.inner)
			.on(Priority.parent == SLA.name)
			.where(Priority.priority == priority)
		)
	sla_list = q.run(as_dict=True)
	res = None

	# move default SLA to the end if present without mutating during iteration
	default_index = next((i for i, sla in enumerate(sla_list) if sla.get("default")), None)
	if default_index is not None:
		sla_list.append(sla_list.pop(default_index))

	for sla in sla_list:
		if matches_condition(sla, doc):
			res = sla
			break
	return res


def matches_condition(sla: dict, doc: Document) -> bool:
	"""Whether `doc` meets the SLA's condition; a condition that fails to run is logged and never met."""
	if not sla.condition:
		return True
	try:
		return bool(frappe.safe_eval(sla.condition, None, get_context(doc)))
	except Exception:
		frappe.log_error(title=f"SLA condition of {sla.name} failed")
		return False


def get_context(d: Document) -> dict:
	"""
	Get safe context for `safe_eval`

	:param doc: `Document` to add in context
	:return: Context with `doc` and safe variables
	"""
	utils = expression_safe_globals()["frappe"]["utils"]
	utils = frappe._dict({k: v for k, v in utils.items() if k not in UNSAFE_CONDITION_UTILS})
	return {
		"doc": d.as_dict(),
		"frappe": frappe._dict(utils=utils),
	}
