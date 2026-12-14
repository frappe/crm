def ui_only(fn):
	"""Mark a whitelisted method that only CRM's own UI calls.

	Frappe's API discovery search leaves it out, so agents find only real tasks.
	`describe_api` still describes it, and calls work as before.
	Every whitelisted method in a `crm/api/<package>/ui.py` module has it.
	"""
	fn.ui_only = True
	return fn
