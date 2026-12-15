import frappe

from crm.api import settings
from crm.api.deprecation import moved_to
from crm.api.settings import ui as settings_ui
from crm.demo.data import (  # released import paths; queued jobs name create_demo_data_in_background
	DEMO_DISCARDED_KEY,
	DEMO_STATE_KEY,
	create_demo_data,
	create_demo_data_in_background,
	queue_demo_data,
)


@frappe.whitelist(methods=["POST"])
@moved_to(settings.discard_demo_data)
def discard_demo_data():
	settings.discard_demo_data()


@frappe.whitelist(methods=["POST"])
@moved_to(settings_ui.clear_demo_data)
def clear_demo_data():
	settings_ui.clear_demo_data()
