import frappe
from frappe import _
from frappe.rate_limiter import rate_limit
from frappe.utils import now_datetime
from frappe.utils.background_jobs import is_job_enqueued

from crm.domain_enrichment.config import ENRICHABLE_DOCTYPES, EnrichmentConfig, get_config
from crm.domain_enrichment.tasks import enqueue_enrichment, enrichment_job_id

# Per-user, per-minute cap on each enrich entry point (each gets its own bucket).
# Both only enqueue a per-doc-deduplicated job -- 10/min is far above any real human
# burst while capping scripted queue-flooding.
ENRICH_RATE_LIMIT = 10


def _enabled_doctypes(cfg: EnrichmentConfig) -> list[str]:
	"""The doctypes enrichment is enabled for, per Settings (allow-list)."""
	if not cfg.setting("enabled"):
		return []
	return list(ENRICHABLE_DOCTYPES)


def _check_writable(cfg, reference_doctype: str, reference_name: str):
	"""Enforce the Settings allow-list and ``write`` permission on a target record."""
	if reference_doctype not in _enabled_doctypes(cfg):
		frappe.throw(
			_("Enrichment is not enabled for {0}.").format(reference_doctype),
			frappe.ValidationError,
		)

	doc = frappe.get_doc(reference_doctype, reference_name)
	doc.check_permission("write")


def get_completed_runs(reference_doctype: str, reference_name: str) -> list[str]:
	"""The record's Completed ``CRM Enrichment Run`` names, newest first. Reverted
	and Failed runs wrote nothing that still stands, so they are left out."""
	return frappe.get_all(
		"CRM Enrichment Run",
		filters={
			"reference_doctype": reference_doctype,
			"reference_name": reference_name,
			"status": "Completed",
		},
		pluck="name",
		order_by="creation desc",
	)


def get_run_changes(runs: list[str]) -> dict[str, list]:
	"""The Change rows of ``runs``, grouped by run name, in row order."""
	if not runs:
		return {}
	rows = frappe.get_all(
		"CRM Enrichment Run Change",
		filters={"parenttype": "CRM Enrichment Run", "parent": ["in", runs]},
		fields=["parent", "fieldname", "new_value"],
		order_by="idx asc",
	)
	out = {}
	for row in rows:
		out.setdefault(row.parent, []).append(row)
	return out


def _undoable_run(runs: list[str]) -> str | None:
	"""The run Undo targets: the newest of ``runs`` (Completed, newest first) that
	changed at least one field. A re-enrich that found nothing new is skipped, so
	Undo still reaches the run that wrote the values."""
	changed = get_run_changes(runs)
	return next((run for run in runs if run in changed), None)


def _enqueue_run(cfg, reference_doctype: str, reference_name: str, website: str) -> dict:
	"""Validate + enqueue one enrichment run for a target record. Shared by
	``enrich`` (initial trigger from the record) and ``retry`` (re-run from a Run).

	Caller must have already resolved the website. Enforces the Settings allow-list
	and ``write`` permission on the target. Uses the per-doc ``job_id`` +
	``deduplicate`` so a second trigger while one is in-flight is a no-op.
	"""
	_check_writable(cfg, reference_doctype, reference_name)

	website = (website or "").strip()
	if not website:
		frappe.throw(_("Set a website on this record before enriching."), frappe.ValidationError)

	return enqueue_enrichment(reference_doctype, reference_name, website, frappe.session.user)


@frappe.whitelist(methods=["POST"])
@rate_limit(limit=ENRICH_RATE_LIMIT, seconds=60)
def enrich(reference_doctype: str, reference_name: str) -> dict:
	"""Fill a lead, deal or organization's fields from its website, in the background.

	Uses the record's own ``website`` field (the "Enrich from Website" button).
	Returns ``{queued: bool, job_id: str, website: str}``; poll ``get_status`` for the end.
	reference_doctype: CRM Lead, CRM Deal or CRM Organization.
	reference_name: the record's name.
	"""
	cfg = get_config()
	doc = frappe.get_doc(reference_doctype, reference_name)
	website = (doc.get("website") or "").strip()
	return _enqueue_run(cfg, reference_doctype, reference_name, website)


@frappe.whitelist(methods=["POST"])
@rate_limit(limit=ENRICH_RATE_LIMIT, seconds=60)
def retry(run: str) -> dict:
	"""Run the enrichment of a CRM Enrichment Run again (the desk "Retry" button).

	Re-enriches the run's linked record, preferring the record's current ``website`` and
	falling back to the website this run originally scraped.
	Returns ``{queued: bool, job_id: str, website: str}``.
	run: the CRM Enrichment Run's name.
	"""
	run_doc = frappe.get_doc("CRM Enrichment Run", run)
	if not run_doc.reference_doctype or not run_doc.reference_name:
		frappe.throw(_("This run has no linked record to re-enrich."), frappe.ValidationError)

	cfg = get_config()
	target = frappe.get_doc(run_doc.reference_doctype, run_doc.reference_name)
	website = (target.get("website") or "").strip() or (run_doc.source_website or "").strip()
	return _enqueue_run(cfg, run_doc.reference_doctype, run_doc.reference_name, website)


@frappe.whitelist(methods=["POST"])
@rate_limit(limit=ENRICH_RATE_LIMIT, seconds=60)
def undo(reference_doctype: str, reference_name: str) -> dict:
	"""Revert the fields the record's newest enrichment run wrote.

	Takes the newest Completed run that changed fields (a re-enrich that changed nothing
	is skipped). The newer Completed runs that changed nothing only confirmed the values
	just reverted, so they are marked Reverted too. Blocked while an enrichment job for the
	record is queued or running.
	Returns ``{reverted: [fieldname, ...], skipped: [fieldname, ...]}``.
	reference_doctype: CRM Lead, CRM Deal or CRM Organization.
	reference_name: the record's name.
	"""
	_check_writable(get_config(), reference_doctype, reference_name)

	if is_job_enqueued(enrichment_job_id(reference_doctype, reference_name)):
		frappe.throw(
			_("Enrichment is still running for this record. Try again once it finishes."),
			frappe.ValidationError,
		)

	runs = get_completed_runs(reference_doctype, reference_name)
	run = _undoable_run(runs)
	if not run:
		frappe.throw(_("There is no enrichment to undo for this record."), frappe.ValidationError)

	out = frappe.get_doc("CRM Enrichment Run", run).undo()
	# Runs are newest first, so every run before the target changed nothing.
	for newer in runs[: runs.index(run)]:
		frappe.db.set_value(
			"CRM Enrichment Run",
			newer,
			{"status": "Reverted", "undone_on": now_datetime(), "undone_by": frappe.session.user},
		)
	return out


@frappe.whitelist(methods=["GET"])
@frappe.read_only()
def get_status(reference_doctype: str, reference_name: str) -> dict:
	"""Return whether the record's enrichment is running and how its last run ended.

	Also the newest run's status (``None`` before any run), so a page opened mid-run can
	show it and tell whether it succeeded once it ends. When that run Completed, also the
	labels of the fields it filled and its notes, the same toast data the 'completed'
	socket event carries, for a run finished by polling.
	Returns ``{running: bool, last_run_status: str | None, filled_fields: [label, ...],
	notes: [str, ...]}``.
	reference_doctype: CRM Lead, CRM Deal or CRM Organization.
	reference_name: the record's name.
	"""
	doc = frappe.get_doc(reference_doctype, reference_name)
	doc.check_permission("read")

	last_run = frappe.db.get_value(
		"CRM Enrichment Run",
		{"reference_doctype": reference_doctype, "reference_name": reference_name},
		["name", "status", "notes"],
		as_dict=True,
		order_by="creation desc",
	)
	filled_fields, notes = [], []
	if last_run and last_run.status == "Completed":
		for change in get_run_changes([last_run.name]).get(last_run.name, []):
			df = doc.meta.get_field(change.fieldname)
			label = _(df.label) if df and df.label else change.fieldname
			if label not in filled_fields:
				filled_fields.append(label)
		notes = (last_run.notes or "").splitlines()

	return {
		"running": is_job_enqueued(enrichment_job_id(reference_doctype, reference_name)),
		"last_run_status": last_run.status if last_run else None,
		"filled_fields": filled_fields,
		"notes": notes,
	}
