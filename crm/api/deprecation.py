import functools
import logging
import os
import warnings

import frappe
from frappe.deprecation_dumpster import FrappeDeprecationWarning

# The warning names the first frame outside Frappe and this module: the real call site.
SKIPPED_FRAMES = (os.path.dirname(frappe.__file__) + os.sep, __file__)

logged_calls: set[tuple[str, str]] = set()


def moved_to(new_fn):
	"""Keep an old whitelisted path working after its method moved to `new_fn`.

	Put it under `@frappe.whitelist(...)`, which keeps the old path's own HTTP methods.
	The old function keeps its signature; its body adapts old arguments and calls `new_fn`.
	The wrapper copies `read_only` from `new_fn`, sets `replaced_by` and logs a deprecation.
	`new_fn` can also be a REST route, such as "GET /api/v2/document/CRM Organization".
	"""
	if isinstance(new_fn, str):
		if not is_route(new_fn):
			raise ValueError(f"{new_fn} is not a REST route, such as 'GET /api/v2/document/<doctype>'")
		new_path = new_fn
	elif new_fn in frappe.whitelisted:
		new_path = get_path(new_fn)
	else:
		raise TypeError(f"{get_path(new_fn)} is not whitelisted")

	def decorate(old_fn):
		old_path = get_path(old_fn)

		@functools.wraps(old_fn)
		def wrapper(*args, **kwargs):
			log_deprecated_call(old_path, new_path)
			return old_fn(*args, **kwargs)

		wrapper.__doc__ = f"Deprecated: use {new_path}."
		wrapper.replaced_by = new_path
		if getattr(new_fn, "read_only", False):
			return frappe.read_only()(wrapper)
		return wrapper

	return decorate


def log_deprecated_call(old_path: str, new_path: str):
	"""Warn Python callers at their call site, and log each old path once per site and process."""
	if frappe.in_test:
		return

	message = f"{old_path} is deprecated and will be removed in the next major release. Use {new_path}."
	warnings.warn(message, FrappeDeprecationWarning, stacklevel=2, skip_file_prefixes=SKIPPED_FRAMES)
	key = (frappe.local.site, old_path)
	if key in logged_calls:
		return
	logged_calls.add(key)
	logger = frappe.logger("crm_deprecation")
	# Outside the dev server, Frappe loggers drop everything below ERROR.
	logger.setLevel(logging.WARNING)
	logger.warning(message)


def is_route(path: str) -> bool:
	method, _, url = path.partition(" ")
	return method in ("GET", "POST", "PUT", "PATCH", "DELETE") and url.startswith("/api/")


def get_path(fn) -> str:
	return f"{fn.__module__}.{fn.__name__}"
