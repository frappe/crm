app_name = "crm"
app_title = "Frappe CRM"
app_publisher = "Frappe Technologies Pvt. Ltd."
app_description = "Kick-ass Open Source CRM"
app_email = "shariq@frappe.io"
app_license = "AGPLv3"
app_icon_url = "/assets/crm/images/logo.svg"
app_icon_title = "CRM"
app_icon_route = "/crm"

# Apps
# ------------------

add_to_apps_screen = [
	{
		"name": "crm",
		"logo": "/assets/crm/images/logo.svg",
		"title": "CRM",
		"route": "/crm",
		"has_permission": "crm.api.check_app_permission",
	}
]

get_site_info = "crm.activation.get_site_info"

export_python_type_annotations = True
require_type_annotated_api_methods = True

# Includes in <head>
# ------------------

# include js, css files in header of desk.html
# app_include_css = "/assets/crm/css/crm.css"
# app_include_js = "/assets/crm/js/crm.js"

# include js, css files in header of web template
# web_include_css = "/assets/crm/css/crm.css"
# web_include_js = "/assets/crm/js/crm.js"

# include custom scss in every website theme (without file extension ".scss")
# website_theme_scss = "crm/public/scss/website"

# include js, css files in header of web form
# webform_include_js = {"doctype": "public/js/doctype.js"}
# webform_include_css = {"doctype": "public/css/doctype.css"}

# include js in page
# page_js = {"page" : "public/js/file.js"}

# include js in doctype views
doctype_js = {
	"Quotation": "public/js/erpnext_quotation_prefill.js",
	"Sales Order": "public/js/erpnext_sales_order_customer.js",
	"CRM Lead": "public/js/domain_enrichment.js",
	"CRM Organization": "public/js/domain_enrichment.js",
	"CRM Deal": "public/js/domain_enrichment.js",
}
# doctype_list_js = {"doctype" : "public/js/doctype_list.js"}
# doctype_tree_js = {"doctype" : "public/js/doctype_tree.js"}
# doctype_calendar_js = {"doctype" : "public/js/doctype_calendar.js"}

# Home Pages
# ----------

# application home page (will override Website Settings)
# home_page = "login"

# website user home page (by Role)
# role_home_page = {
# "Role": "home_page"
# }

website_route_rules = [
	{"from_route": "/crm/<path:app_path>", "to_route": "crm"},
	{"from_route": "/crm-form/<route>", "to_route": "crm_form"},
	{"from_route": "/crm-book/<route>", "to_route": "crm_book"},
]

# Generators
# ----------

# automatically create page for each record of this doctype
# website_generators = ["Web Page"]

# Jinja
# ----------

# add methods and filters to jinja environment
jinja = {"methods": ["crm.utils.site_url.get_site_url"]}

# Setup wizard
# setup_wizard_requires = "assets/crm/js/setup_wizard.js"
# setup_wizard_stages = "crm.setup.setup_wizard.setup_wizard.get_setup_stages"
# setup_wizard_test = "crm.setup.setup_wizard.test_setup_wizard.run_setup_wizard_test"

# Installation
# ------------

before_install = "crm.install.before_install"
after_install = [
	"crm.install.after_install",
	"crm.install.mark_setup_started",
	"crm.api.connector.ensure_gateway_client",
	"frappe.search.sqlite_search.build_index_in_background",
]

# Uninstallation
# ------------

before_uninstall = "crm.uninstall.before_uninstall"
# after_uninstall = "crm.uninstall.after_uninstall"

# Integration Setup
# ------------------
# To set up dependencies/integrations with other apps
# Name of the app being installed is passed as an argument

# before_app_install = "crm.utils.before_app_install"
after_app_install = "crm.install.after_app_install"

# Integration Cleanup
# -------------------
# To clean up dependencies/integrations with other apps
# Name of the app being uninstalled is passed as an argument

# before_app_uninstall = "crm.utils.before_app_uninstall"
# after_app_uninstall = "crm.utils.after_app_uninstall"

# Desk Notifications
# ------------------
# See frappe.core.notifications.get_notification_config

# notification_config = "crm.notifications.get_notification_config"

# Permissions
# -----------
# Permissions evaluated in scripted ways

permission_query_conditions = {
	"CRM Lead": "crm.permissions.org_hierarchy.get_lead_permission_query_conditions",
	"CRM Deal": "crm.permissions.org_hierarchy.get_deal_permission_query_conditions",
	"CRM Call Log": "crm.permissions.org_hierarchy.get_call_log_permission_query_conditions",
	"FCRM Note": "crm.permissions.reference_records.get_note_permission_query_conditions",
	"CRM Task": "crm.permissions.reference_records.get_task_permission_query_conditions",
	"WA Message": "crm.permissions.reference_records.get_whatsapp_message_permission_query_conditions",
	"CRM Notification": "crm.fcrm.doctype.crm_notification.crm_notification.get_permission_query_conditions",
	"CRM Enrichment Run": "crm.domain_enrichment.doctype.crm_enrichment_run.crm_enrichment_run.get_permission_query_conditions",
	"Data Import": "crm.permissions.data_import.get_permission_query_conditions",
	"File": "crm.permissions.files.get_permission_query_conditions",
	"CRM Booking": "crm.fcrm.doctype.crm_booking.crm_booking.get_permission_query_conditions",
	"CRM Booking Invite": "crm.fcrm.doctype.crm_booking_invite.crm_booking_invite.get_permission_query_conditions",
	"Automation Run": "crm.permissions.automation_flow.get_run_permission_query_conditions",
	"CRM Telephony Agent": "crm.permissions.telephony_agent.get_permission_query_conditions",
}

has_permission = {
	"CRM Lead": "crm.permissions.org_hierarchy.has_lead_permission",
	"CRM Deal": "crm.permissions.org_hierarchy.has_deal_permission",
	"CRM Call Log": "crm.permissions.org_hierarchy.has_call_log_permission",
	"FCRM Note": "crm.permissions.reference_records.has_note_permission",
	"CRM Task": "crm.permissions.reference_records.has_task_permission",
	"WA Message": "crm.permissions.reference_records.has_whatsapp_message_permission",
	"CRM Notification": "crm.fcrm.doctype.crm_notification.crm_notification.has_permission",
	"CRM Enrichment Run": "crm.domain_enrichment.doctype.crm_enrichment_run.crm_enrichment_run.has_permission",
	"Data Import": "crm.permissions.data_import.has_permission",
	"CRM Booking": "crm.fcrm.doctype.crm_booking.crm_booking.has_permission",
	"CRM Booking Invite": "crm.fcrm.doctype.crm_booking_invite.crm_booking_invite.has_permission",
	"CRM Booking Page": "crm.fcrm.doctype.crm_booking_page.crm_booking_page.has_permission",
	"Automation Run": "crm.permissions.automation_flow.has_run_permission",
	"CRM View Settings": "crm.permissions.view_settings.has_permission",
	"CRM Telephony Agent": "crm.permissions.telephony_agent.has_permission",
}

# Automation Engine
# ---------------
# CRM relationships, actions and events available to Automation Flows

automation_relationships = ["crm.automation.relationships.CRMRelationshipProvider"]

automation_actions = [
	"crm.automation.actions.AdjustLeadScore",
	"crm.automation.actions.SetLeadTemperature",
	"crm.automation.actions.ConvertLeadToDeal",
	"crm.automation.actions.SendEmailToRecord",
	"crm.automation.actions.SendCRMNotification",
]

# Correlation options are the keys `crm.automation.events` actually emits, offered to the
# builder so waiting on an event never means hand-writing a Jinja expression.
MESSAGE_CORRELATIONS = [
	{"label": "This email thread", "value": "{{ doc.message_id or doc.name }}"},
	{
		"label": "This lead or deal",
		"value": "{{ doc.reference_doctype }}:{{ doc.reference_name }}",
	},
]
RECORD_CORRELATION = [{"label": "This record", "value": "{{ doc.name }}"}]

# `subject` names the record an event is about, so a flow triggers on that record rather than
# on whatever document the emitter held. Either a fixed doctype with the payload key holding
# its name, or the payload keys for a reference that may be a Lead or a Deal.
REFERENCE_SUBJECT = {
	"doctype_key": "reference_doctype",
	"name_key": "reference_name",
	"doctypes": ["CRM Lead", "CRM Deal"],
}
LEAD_SUBJECT = {"doctype": "CRM Lead", "name_key": "lead"}
DEAL_SUBJECT = {"doctype": "CRM Deal", "name_key": "deal"}

automation_events = [
	{
		"crm.prospect_message_sent": {
			"label": "We emailed the prospect",
			"subject": REFERENCE_SUBJECT,
			"correlation_options": MESSAGE_CORRELATIONS,
		},
		"crm.prospect_message_received": {
			"label": "The prospect replied",
			"subject": REFERENCE_SUBJECT,
			"correlation_options": MESSAGE_CORRELATIONS,
		},
		"crm.lead_qualified": {"label": "Lead was qualified", "subject": LEAD_SUBJECT},
		"crm.lead_converted": {
			"label": "Lead became a deal",
			"subject": LEAD_SUBJECT,
			"correlation_options": RECORD_CORRELATION,
		},
		"crm.deal_stage_changed": {
			"label": "Deal changed stage",
			"subject": DEAL_SUBJECT,
			"correlation_options": RECORD_CORRELATION,
		},
		"crm.deal_won": {
			"label": "Deal was won",
			"subject": DEAL_SUBJECT,
			"correlation_options": RECORD_CORRELATION,
		},
		"crm.deal_lost": {
			"label": "Deal was lost",
			"subject": DEAL_SUBJECT,
			"correlation_options": RECORD_CORRELATION,
		},
		"crm.task_overdue": {
			"label": "Task went overdue",
			"subject": REFERENCE_SUBJECT,
			"correlation_options": RECORD_CORRELATION,
		},
	}
]

# DocType Class
# ---------------
# Mixins stack with other apps' overrides, e.g. Helpdesk's Assignment Rule

extend_doctype_class = {
	"Assignment Rule": ["crm.extends.assignment_rule.CRMAssignmentRule"],
	"Data Import": ["crm.extends.data_import.CRMDataImport"],
	"File": ["crm.extends.file.CRMFile"],
}

# Document Events
# ---------------
# Hook on document methods and events

doc_events = {
	"Automation Flow": {
		"validate": ["crm.permissions.automation_flow.require_author_limits"],
	},
	"DocType": {
		"on_update": ["crm.api.generic_pages.clear_doctype_slugs"],
		"after_rename": ["crm.api.generic_pages.clear_doctype_slugs", "crm.search_sqlite.on_doctype_change"],
		"on_trash": ["crm.search_sqlite.on_doctype_change"],
	},
	"Event": {
		"before_validate": [
			"crm.api.activity.event.hold_google_sync",
			"crm.api.activity.event.link_participants",
		],
		"after_insert": ["crm.api.activity.event.push_to_google"],
		"on_update": ["crm.api.booking.sync_booking_from_event"],
		"on_trash": ["crm.api.booking.sync_booking_from_event"],
	},
	"Contact": {
		"validate": ["crm.api.contact.deal_sync.validate"],
		"after_rename": ["crm.record_search.on_rename"],
	},
	"Notification Log": {
		"before_insert": ["crm.extends.notification_log.before_insert"],
	},
	"ToDo": {
		"validate": ["crm.api.activity.todo.validate"],
		"after_insert": ["crm.api.activity.todo.after_insert"],
		"on_trash": ["crm.api.activity.todo.on_trash"],
		"on_update": [
			"crm.api.activity.todo.on_update",
			"crm.api.inbox.writers.on_assignment_change",
		],
	},
	"Communication": {
		"after_insert": [
			"crm.api.activity.email_match.link_to_sender_record",
			"crm.utils.on_communication_insert",
			"crm.api.inbox.unmatched.hooks.on_email",
			"crm.automation.events.on_communication",
			"crm.api.booking_invites.email.on_communication",
		],
		"on_update": ["crm.utils.on_communication_update", "crm.api.inbox.unmatched.hooks.on_email_update"],
		"on_change": ["crm.api.activity.email.stamp_send_time"],
	},
	"Comment": {
		"after_insert": ["crm.utils.on_comment_insert"],
		"on_update": ["crm.api.activity.comment.on_update"],
	},
	"WA Profile": {
		"validate": [
			"crm.permissions.reference_records.validate_profile_links",
			"crm.api.whatsapp_conversation.refuse_second_holder",
		],
	},
	"WA Message": {
		"validate": ["crm.api.whatsapp.validate", "crm.permissions.reference_records.validate_reference"],
		"on_submit": [
			"crm.api.whatsapp.update_reference_modified",
			"crm.api.whatsapp.record_interaction",
			"crm.api.inbox.unmatched.hooks.on_whatsapp_message",
		],
		"on_update": ["crm.automation.events.on_whatsapp_message"],
	},
	"FCRM Note": {
		"validate": ["crm.permissions.reference_records.validate_reference"],
	},
	"CRM Task": {
		"validate": ["crm.permissions.reference_records.validate_reference"],
	},
	"CRM Deal": {
		"on_update": [
			"crm.fcrm.doctype.erpnext_crm_settings.erpnext_crm_settings.create_customer_in_erpnext",
			"crm.automation.events.on_deal_update",
			"crm.api.inbox.writers.on_owner_change",
		],
		"on_trash": ["crm.api.inbox.writers.delete_items"],
		"after_rename": ["crm.record_search.on_rename"],
	},
	"CRM Lead": {
		"on_update": ["crm.automation.events.on_lead_update", "crm.api.inbox.writers.on_owner_change"],
		"on_trash": ["crm.api.inbox.writers.delete_items"],
		"after_rename": ["crm.record_search.on_rename"],
	},
	"CRM Organization": {
		"after_rename": ["crm.record_search.on_rename"],
	},
	"Sales Order": {
		"on_submit": ["crm.integrations.erpnext.deal_outcomes.sales_order_submitted"],
		"before_validate": [
			"crm.fcrm.doctype.erpnext_crm_settings.erpnext_crm_settings.create_customer_on_sales_order",
			"crm.fcrm.doctype.erpnext_crm_settings.erpnext_crm_settings.drop_unlinked_deal_contact",
		],
	},
	"Quotation": {
		"validate": ["crm.integrations.erpnext.deal_outcomes.validate_quotation_deal"],
		# a cancel saves changed fields, and does not run validate
		"before_cancel": ["crm.integrations.erpnext.deal_outcomes.validate_quotation_deal"],
		"on_change": ["crm.integrations.erpnext.deal_outcomes.quotation_changed"],
		"after_insert": [
			"crm.fcrm.doctype.erpnext_crm_settings.erpnext_crm_settings.notify_deal_quotation_change"
		],
		"on_update": [
			"crm.fcrm.doctype.erpnext_crm_settings.erpnext_crm_settings.notify_deal_quotation_change"
		],
		"on_trash": [
			"crm.fcrm.doctype.erpnext_crm_settings.erpnext_crm_settings.notify_deal_quotation_change"
		],
	},
	"Item": {
		"after_insert": ["crm.integrations.erpnext.item.after_insert"],
		"on_update": ["crm.integrations.erpnext.item.on_update"],
		"before_rename": ["crm.integrations.erpnext.item.before_rename"],
		"after_rename": ["crm.integrations.erpnext.item.after_rename"],
		"on_trash": ["crm.integrations.erpnext.item.on_trash"],
	},
	"User Permission": {
		"before_validate": ["crm.integrations.erpnext.user_permission.before_validate"],
		"after_insert": ["crm.integrations.erpnext.user_permission.after_insert"],
		"on_update": ["crm.integrations.erpnext.user_permission.on_update"],
		"on_trash": ["crm.integrations.erpnext.user_permission.on_trash"],
	},
	"DocShare": {
		"before_validate": ["crm.integrations.erpnext.doc_share.before_validate"],
		"after_insert": ["crm.integrations.erpnext.doc_share.after_insert"],
		"on_update": ["crm.integrations.erpnext.doc_share.on_update"],
		"on_trash": ["crm.integrations.erpnext.doc_share.on_trash"],
	},
	"Custom Sidebar": {
		"validate": ["crm.fcrm.sidebar.validate_layer"],
		"on_update": ["crm.search_sqlite.on_sidebar_layer_change"],
		"on_trash": ["crm.search_sqlite.on_sidebar_layer_change"],
	},
	"User": {
		"before_validate": ["crm.api.live_demo.validate_user"],
		"validate": ["crm.api.availability.validate_user"],
		"on_update": ["crm.api.availability.on_user_update"],
		"validate_reset_password": ["crm.api.live_demo.validate_reset_password"],
	},
}

# The whatsapp app has no role model of its own; this gates its whitelisted
# endpoints on CRM's sales roles.
whatsapp_access_guard = ["crm.api.whatsapp.validate_access"]

# CRM creates these from new senders itself; their WA Account append action rows are the
# switch set from CRM's WhatsApp account settings.
whatsapp_managed_doctypes = ["CRM Lead", "CRM Deal"]

# Scheduled Tasks
# ---------------

scheduler_events = {
	"all": [
		"crm.api.activity.event.trigger_offset_event_notifications",
		"crm.api.booking.send_guest_reminders",
		"crm.api.booking.cancel_bookings_closed_elsewhere",
	],
	"hourly": [
		"crm.api.activity.event.trigger_hourly_event_notifications",
		"crm.automation.events.emit_overdue_tasks",
		"crm.api.dashboard.digest.send_morning_digests",
	],
	"daily": [
		"crm.api.activity.event.trigger_daily_event_notifications",
		"crm.api.activity.event.purge_event_reminder_logs",
		"crm.fcrm.doctype.crm_invitation.crm_invitation.expire_invitations",
		"crm.api.lists.views.clear_old_versions",
		"crm.telemetry.capture_feature_state",
		"crm.api.inbox.unmatched.rows.delete_expired",
	],
	"weekly": ["crm.api.activity.event.trigger_weekly_event_notifications"],
	"daily_long": ["crm.lead_syncing.background_sync.sync_leads_from_sources_daily"],
	"hourly_long": ["crm.lead_syncing.background_sync.sync_leads_from_sources_hourly"],
	"monthly_long": ["crm.lead_syncing.background_sync.sync_leads_from_sources_monthly"],
	"cron": {
		"*/5 * * * *": [
			"crm.lead_syncing.background_sync.sync_leads_from_sources_5_minutes",
			"crm.fcrm.doctype.crm_task.reminders.send_follow_up_reminders",
			"crm.api.inbox.writers.return_snoozed",
		],
		"*/10 * * * *": ["crm.lead_syncing.background_sync.sync_leads_from_sources_10_minutes"],
		"*/15 * * * *": ["crm.lead_syncing.background_sync.sync_leads_from_sources_15_minutes"],
	},
}

# Testing
# -------

before_tests = "crm.tests.before_tests"
# CRM tests still find users by email; Frappe 17 gives new users random IDs
email_as_user_id_in_tests = True

# Overriding Methods
# ------------------------------
#
override_whitelisted_methods = {
	"frappe.desk.form.assign_to.add": "crm.api.record.assignment.add",
	"frappe.desk.form.assign_to.add_multiple": "crm.api.record.assignment.add_multiple",
	"frappe.desk.form.assign_to.remove": "crm.api.record.assignment.remove",
	"frappe.desk.form.assign_to.remove_multiple": "crm.api.record.assignment.remove_multiple",
}
#
# each overriding function accepts a `data` argument;
# generated from the base implementation of the doctype dashboard,
# along with any modifications made in other Frappe apps
# override_doctype_dashboards = {
# "Task": "crm.task.get_dashboard_data"
# }

# exempt linked doctypes from being automatically cancelled
#
# auto_cancel_exempted_doctypes = ["Auto Repeat"]

# Ignore links to specified DocTypes when deleting documents
# -----------------------------------------------------------

# A CRM Notification can point at any record, so it must not block deleting one.
ignore_links_on_delete = ["Failed Lead Sync Log", "CRM Notification", "CRM Inbox Item"]

# Request Events
# ----------------
# before_request = ["crm.utils.before_request"]
# after_request = ["crm.utils.after_request"]

# Job Events
# ----------
# before_job = ["crm.utils.before_job"]
# after_job = ["crm.utils.after_job"]

# User Data Protection
# --------------------

# user_data_fields = [
# {
# "doctype": "{doctype_1}",
# "filter_by": "{filter_by}",
# "redact_fields": ["{field_1}", "{field_2}"],
# "partial": 1,
# },
# {
# "doctype": "{doctype_2}",
# "filter_by": "{filter_by}",
# "partial": 1,
# },
# {
# "doctype": "{doctype_3}",
# "strict": False,
# },
# {
# "doctype": "{doctype_4}"
# }
# ]

# Authentication and authorization
# --------------------------------

# auth_hooks = [
# "crm.auth.validate"
# ]

setup_wizard_auto_complete = True

after_migrate = [
	"crm.api.generic_pages.clear_doctype_slugs",
	"crm.fcrm.doctype.fcrm_settings.fcrm_settings.after_migrate",
	"crm.api.connector.ensure_gateway_client",
	"crm.api.whatsapp.add_roles",
	"crm.domain_enrichment.install.seed_default_rules_and_mappings",
	"crm.install.add_web_form_custom_fields",
	"crm.install.add_assignment_index",
	"crm.search_sqlite.refresh_parent_doctypes",
]

# Flow (Frappe develop only) syncs these after migrate and app installs
flow_agents = ["crm.setup.agent.get_agents"]

sqlite_search = [
	"crm.search_sqlite.CRMSearch",
	"crm.record_search.CRMLeadSearch",
	"crm.record_search.CRMDealSearch",
	"crm.record_search.CRMContactSearch",
	"crm.record_search.CRMOrganizationSearch",
]

standard_dropdown_items = [
	{
		"name1": "app_selector",
		"label": "Apps",
		"type": "Route",
		"route": "#",
		"is_standard": 1,
	},
	{
		"name1": "settings",
		"label": "Settings",
		"type": "Route",
		"icon": "settings",
		"route": "#",
		"is_standard": 1,
	},
	{
		"name1": "customize_sidebar",
		"label": "Customize sidebar",
		"type": "Route",
		"icon": "panel-left",
		"route": "#",
		"is_standard": 1,
	},
	{
		"name1": "login_to_fc",
		"label": "Login to Frappe Cloud",
		"type": "Route",
		"route": "#",
		"is_standard": 1,
	},
	{
		"name1": "help",
		"label": "Help",
		"type": "Route",
		"icon": "circle-question-mark",
		"route": "#",
		"is_standard": 1,
	},
	{
		"name1": "explore_crm",
		"label": "Explore CRM",
		"type": "Route",
		"icon": "compass",
		"route": "#",
		"is_standard": 1,
	},
	{
		"name1": "documentation",
		"label": "Documentation",
		"type": "Route",
		"icon": "book-open",
		"route": "https://docs.frappe.io/crm",
		"open_in_new_window": 1,
		"parent_submenu": "help",
		"is_standard": 1,
	},
	{
		"name1": "about",
		"label": "About",
		"type": "Route",
		"icon": "info",
		"route": "#",
		"parent_submenu": "help",
		"is_standard": 1,
	},
	{
		"name1": "separator",
		"label": "",
		"type": "Separator",
		"is_standard": 1,
	},
]
