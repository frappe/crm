# Copyright (c) 2026, Frappe Technologies Pvt. Ltd. and contributors
# For license information, please see license.txt

import json
from dataclasses import dataclass
from datetime import date, datetime, time, timedelta

import frappe
from frappe import _
from frappe.utils import get_first_day, getdate

from crm.fcrm.doctype.crm_dashboard.home_widgets import DOCTYPES, check_filters

HOME_PREFIX = "Home - "
MANAGER_ROLES = ("Sales Manager", "System Manager")
DOCTYPE_OPTIONS = ("Lead", "Deal", "Both")
# Rolling windows the sales cards compare against the window before them, as Helpdesk's cards do.
PERIOD_DAYS = {"last_week": 7, "last_month": 30, "last_3_months": 90}
# The calendar month so far, up to today.
THIS_MONTH = "this_month"
PERIODS = (THIS_MONTH, *PERIOD_DAYS)
DEFAULT_PERIOD = "last_month"
GRID_COLUMNS = 20


@dataclass(frozen=True)
class Widget:
	manager_only: bool = False
	doctype_setting: bool = True
	period_setting: bool = False
	filter_setting: bool = False
	min_w: int = 1
	min_h: int = 1


WIDGETS = {
	"tasks": Widget(doctype_setting=False, min_w=12, min_h=8),
	"leads_and_deals": Widget(),
	"leads": Widget(doctype_setting=False),
	"deals": Widget(doctype_setting=False),
	"recently_opened": Widget(),
	"no_next_step": Widget(),
	"todays_meetings": Widget(doctype_setting=False),
	"funnel_conversion": Widget(doctype_setting=False, period_setting=True),
	"won_this_month": Widget(doctype_setting=False, period_setting=True),
	"expected_revenue": Widget(doctype_setting=False, period_setting=True),
	"top_open_deals": Widget(doctype_setting=False),
	"team_overview": Widget(manager_only=True, period_setting=True, filter_setting=True, min_h=10),
	"team_replies_waiting": Widget(manager_only=True),
	"overdue_and_unassigned": Widget(manager_only=True, doctype_setting=False),
}


@dataclass(frozen=True)
class Period:
	"""A widget's window: from_date up to to_date (today), both days counted."""

	name: str
	from_date: date
	to_date: date

	@property
	def days(self) -> int:
		return (self.to_date - self.from_date).days + 1

	@property
	def since(self) -> datetime:
		return datetime.combine(self.from_date, time.min)

	def as_dict(self) -> dict:
		return {"period": self.name, "from_date": str(self.from_date), "to_date": str(self.to_date)}


def get_period(name: str) -> Period:
	today = getdate()
	if name == THIS_MONTH:
		return Period(name, get_first_day(today), today)
	if name not in PERIOD_DAYS:
		frappe.throw(_("Unknown period {0}").format(name))
	return Period(name, today - timedelta(days=PERIOD_DAYS[name] - 1), today)


def period_days(period: str) -> int:
	return get_period(period).days


def role_for(user: str) -> str:
	if user == "Administrator" or set(MANAGER_ROLES) & set(frappe.get_roles(user)):
		return "manager"
	return "agent"


class HomeLayout:
	def __init__(self, user: str | None = None):
		self.user = user or frappe.session.user
		self.role = role_for(self.user)

	def get(self) -> dict:
		name = self._record()
		if not name:
			return {"layout": RoleDefault(self.role).get_layout(), "is_default": True, "role": self.role}
		layout = load(frappe.db.get_value("CRM Dashboard", name, "layout"))
		return {"layout": allowed_items(layout, self.role), "is_default": False, "role": self.role}

	def save(self, layout) -> dict:
		layout = validate_layout(layout, self.role)
		name = self._record()
		if name:
			frappe.db.set_value("CRM Dashboard", name, "layout", json.dumps(layout))
		else:
			frappe.get_doc(
				{
					"doctype": "CRM Dashboard",
					"title": HOME_PREFIX + self.user,
					"private": 1,
					"user": self.user,
					"layout": json.dumps(layout),
				}
			).insert(ignore_permissions=True)
		return self.get()

	def reset(self) -> dict:
		if name := self._record():
			frappe.delete_doc("CRM Dashboard", name, ignore_permissions=True)
		return self.get()

	def _record(self) -> str | None:
		return frappe.db.get_value("CRM Dashboard", {"user": self.user, "name": ["like", HOME_PREFIX + "%"]})


class RoleDefault:
	def __init__(self, role: str):
		if role not in BUILT_IN_DEFAULTS:
			frappe.throw(_("Unknown role {0}").format(role))
		self.role = role
		self.name = f"{HOME_PREFIX}{role.title()} Default"

	def get(self) -> dict:
		return {
			"layout": self.get_layout(),
			"is_default": not frappe.db.exists("CRM Dashboard", self.name),
			"role": self.role,
		}

	def get_layout(self) -> list:
		layout = frappe.db.get_value("CRM Dashboard", self.name, "layout")
		return allowed_items(load(layout), self.role) if layout else BUILT_IN_DEFAULTS[self.role]()

	def save(self, layout) -> dict:
		layout = json.dumps(validate_layout(layout, self.role))
		if frappe.db.exists("CRM Dashboard", self.name):
			frappe.db.set_value("CRM Dashboard", self.name, "layout", layout)
		else:
			frappe.get_doc({"doctype": "CRM Dashboard", "title": self.name, "layout": layout}).insert(
				ignore_permissions=True
			)
		return self.get()

	def reset(self) -> dict:
		if frappe.db.exists("CRM Dashboard", self.name):
			frappe.delete_doc("CRM Dashboard", self.name, ignore_permissions=True)
		return self.get()


def validate_layout(layout, role: str) -> list:
	layout = load(layout) if isinstance(layout, str) else layout
	if not isinstance(layout, list):
		frappe.throw(_("Home layout must be a list of widgets"))

	seen = set()
	items = []
	for item in layout:
		name = item.get("name") if isinstance(item, dict) else None
		if name not in WIDGETS:
			frappe.throw(_("Unknown Home widget {0}").format(name))
		if name in seen:
			frappe.throw(_("Home widget {0} is added twice").format(name))
		if WIDGETS[name].manager_only and role != "manager":
			frappe.throw(_("Home widget {0} is only available to managers").format(name))
		seen.add(name)
		items.append({"name": name, "config": _config(name, item.get("config")), "layout": _position(item)})
	return items


def allowed_items(layout: list, role: str) -> list:
	return [
		_fit_minimum(item)
		for item in layout
		if item.get("name") in WIDGETS and (role == "manager" or not WIDGETS[item["name"]].manager_only)
	]


# Layouts saved before a widget had a minimum size still render, at that size.
def _fit_minimum(item: dict) -> dict:
	widget = WIDGETS[item["name"]]
	layout = item.get("layout") or {}
	if layout.get("w", widget.min_w) < widget.min_w:
		layout = {**layout, "x": 0, "w": widget.min_w}
	if layout.get("h", widget.min_h) < widget.min_h:
		layout = {**layout, "h": widget.min_h}
	return {**item, "layout": layout} if layout != item.get("layout") else item


def load(layout: str | None) -> list:
	try:
		return json.loads(layout or "[]")
	except ValueError:
		frappe.throw(_("Home layout is not valid JSON"))


def _config(name: str, config) -> dict:
	widget = WIDGETS[name]
	config = config or {}
	allowed = {"doctype"} if widget.doctype_setting else set()
	if widget.period_setting:
		allowed.add("period")
	if widget.filter_setting:
		allowed.add("filters")
	if not isinstance(config, dict) or set(config) - allowed:
		frappe.throw(_("Home widget {0} has no such setting").format(name))

	settings = {}
	if "doctype" in config:
		if config["doctype"] not in DOCTYPE_OPTIONS:
			frappe.throw(_("Home widget {0} can only be set to Lead, Deal or Both").format(name))
		settings["doctype"] = config["doctype"]
	if "period" in config:
		if config["period"] not in PERIODS:
			frappe.throw(
				_("Home widget {0} can only use this month, last week, last month or last 3 months").format(
					name
				)
			)
		settings["period"] = config["period"]
	if config.get("filters"):
		check_filters(DOCTYPES[settings.get("doctype", "Both")], config["filters"])
		settings["filters"] = config["filters"]
	return settings


def _position(item: dict) -> dict:
	layout = item.get("layout")
	keys = ("x", "y", "w", "h")
	valid = (
		isinstance(layout, dict)
		and all(isinstance(layout.get(k), int) and layout[k] >= 0 for k in keys)
		and layout["w"] >= 1
		and layout["h"] >= 1
		and layout["x"] + layout["w"] <= GRID_COLUMNS
	)
	if not valid:
		frappe.throw(_("Home widget {0} has an invalid position").format(item["name"]))
	widget = WIDGETS[item["name"]]
	if layout["w"] < widget.min_w or layout["h"] < widget.min_h:
		frappe.throw(_("Home widget {0} is smaller than its minimum size").format(item["name"]))
	return {**{k: layout[k] for k in keys}, "i": item["name"]}


# Heights fit the content; see widgets.js for the arithmetic.
def _item(name: str, x: int, y: int, w: int = 10, h: int = 10, period: str | None = None) -> dict:
	config = {}
	if period:
		config["period"] = period
	return {"name": name, "config": config, "layout": {"x": x, "y": y, "w": w, "h": h, "i": name}}


# Today's calls sits beside the main widget, as tall as it.
def agent_default() -> list:
	return [
		_item("tasks", 0, 0, w=14, h=8),
		_item("todays_meetings", 14, 0, w=6, h=8),
	]


def manager_default() -> list:
	return [
		_item("team_overview", 0, 0, w=14, h=10),
		_item("todays_meetings", 14, 0, w=6, h=10),
	]


BUILT_IN_DEFAULTS = {"agent": agent_default, "manager": manager_default}
