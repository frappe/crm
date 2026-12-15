import json
import re

import frappe
from frappe import _
from frappe.model.utils.user_settings import get_user_settings, update_user_settings

# the user settings key, under the doctype, that holds the user's own record page layout
SETTINGS_KEY = "record_layout"
LISTS = ("tabs", "panelSections", "quickActions")
ITEM_KEYS = {
	"tabs": ("hidden", "label", "icon"),
	"panelSections": ("hidden", "collapsed", "sticky"),
	"quickActions": ("hidden", "label", "icon"),
}
# keys whose value is text; every other key is true or false
TEXT_KEYS = ("label", "icon")
MAX_NAMES = 200
MAX_NAME_LENGTH = 140
MAX_LABEL_LENGTH = 60
ICON_PATTERN = re.compile(r"^lucide-[a-z0-9]+(-[a-z0-9]+)*$")
MAX_JSON_LENGTH = 20_000


def get_layout(doctype: str) -> dict:
	"""The session user's own layout of the doctype's record page; {} when they have none."""
	settings = json.loads(get_user_settings(doctype) or "{}")
	layout = settings.get(SETTINGS_KEY) if isinstance(settings, dict) else None
	return layout if isinstance(layout, dict) else {}


def save_layout(doctype: str, layout: dict) -> dict:
	"""Keep `layout` as the session user's own layout, after `clean_layout`; an empty one removes it."""
	cleaned = clean_layout(layout)
	update_user_settings(doctype, {SETTINGS_KEY: cleaned or None})
	return cleaned


def reset_layout(doctype: str) -> dict:
	"""Remove the session user's own layout and return it."""
	removed = get_layout(doctype)
	update_user_settings(doctype, {SETTINGS_KEY: None})
	return removed


def clean_layout(layout: dict) -> dict:
	"""The layout with empty lists and items left out; throws on a key, name or value the page does not take."""
	if not isinstance(layout, dict):
		throw(_("The layout must be an object"))
	unknown = set(layout) - {"order", *LISTS}
	if unknown:
		throw(
			_("Unknown layout keys: {0}. Use order, tabs, panelSections and quickActions.").format(
				sorted(unknown)
			)
		)
	cleaned = {}
	if order := clean_order(layout.get("order")):
		cleaned["order"] = order
	for list_name in LISTS:
		if items := clean_items(list_name, layout.get(list_name)):
			cleaned[list_name] = items
	if len(json.dumps(cleaned)) > MAX_JSON_LENGTH:
		throw(_("The layout is too long"))
	return cleaned


def clean_order(order) -> dict:
	if order is None:
		return {}
	if not isinstance(order, dict):
		throw(_("order must be an object of name lists"))
	unknown = set(order) - set(LISTS)
	if unknown:
		throw(_("order takes tabs, panelSections and quickActions, not {0}").format(sorted(unknown)))
	cleaned = {}
	for list_name, names in order.items():
		if not isinstance(names, list):
			throw(_("order.{0} must be a list of names").format(list_name))
		names = [check_name(name, f"order.{list_name}") for name in names]
		if len(names) > MAX_NAMES:
			throw(_("order.{0} has more than {1} names").format(list_name, MAX_NAMES))
		if names:
			cleaned[list_name] = list(dict.fromkeys(names))
	return cleaned


def clean_items(list_name: str, items) -> dict:
	if items is None:
		return {}
	if not isinstance(items, dict):
		throw(_("{0} must be an object keyed by name").format(list_name))
	if len(items) > MAX_NAMES:
		throw(_("{0} has more than {1} items").format(list_name, MAX_NAMES))
	keys = ITEM_KEYS[list_name]
	cleaned = {}
	for name, values in items.items():
		check_name(name, list_name)
		if not isinstance(values, dict) or set(values) - set(keys):
			throw(_("{0}.{1} takes only {2}").format(list_name, name, ", ".join(keys)))
		kept = {key: clean_value(f"{list_name}.{name}.{key}", key, value) for key, value in values.items()}
		kept = {key: value for key, value in kept.items() if value is not None}
		if kept:
			cleaned[name] = kept
	return cleaned


def clean_value(path: str, key: str, value):
	"""A key's value as kept: true or false, or a label or lucide icon name; None drops the key."""
	if value is None:
		return None
	if key not in TEXT_KEYS:
		if not isinstance(value, bool):
			throw(_("{0} must be true or false").format(path))
		return value
	if not isinstance(value, str):
		throw(_("{0} must be text").format(path))
	value = value.strip()
	if key == "label" and len(value) > MAX_LABEL_LENGTH:
		throw(_("{0} is longer than {1} characters").format(path, MAX_LABEL_LENGTH))
	if key == "icon" and value and not ICON_PATTERN.match(value):
		throw(_("{0} must be a lucide icon name, such as lucide-mail").format(path))
	return value or None


def check_name(name, path: str) -> str:
	if not isinstance(name, str) or not name.strip() or len(name) > MAX_NAME_LENGTH:
		throw(_("{0}: a name must be a short string").format(path))
	return name


def throw(message: str):
	frappe.throw(message, frappe.ValidationError, title=_("Invalid page layout"))
