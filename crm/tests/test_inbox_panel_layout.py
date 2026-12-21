import frappe
from frappe.tests import IntegrationTestCase

from crm.api.customize import get_form_layout, get_layout_parts, reset_form_layout, save_form_layout
from crm.api.record.ui import get_fields_layout, get_sidepanel_sections
from crm.form_layout.parts import get_own_parts
from crm.form_layout.site_layout import get_site_layout, set_site_layout
from crm.tests.test_form_layout_api import get_section_names, make_user

DEAL_SIDE_PANEL = [
	{"label": "Contacts", "name": "contacts_section", "opened": True, "editable": False, "contacts": []},
	{
		"label": "Deal",
		"name": "deal_section",
		"opened": True,
		"columns": [{"name": "deal_column", "fields": ["status", "deal_owner"]}],
	},
]


class TestInboxPanelLayout(IntegrationTestCase):
	"""A lead's or a deal's Inbox Panel: the Side Panel's field sections until saved, then its own."""

	def setUp(self):
		frappe.set_user("Administrator")
		set_site_layout("CRM Deal", "Side Panel", DEAL_SIDE_PANEL)
		reset_form_layout("CRM Deal", "Inbox Panel")

	def tearDown(self):
		frappe.set_user("Administrator")

	def test_falls_back_to_the_side_panels_field_sections(self):
		layout = get_form_layout("CRM Deal", "Inbox Panel")
		self.assertTrue(layout["is_default"])
		self.assertEqual(layout["tabs"], [])
		self.assertEqual(get_section_names(layout), ["deal_section"])
		self.assertEqual(layout["sections"][0]["columns"][0]["fields"], ["status", "deal_owner"])
		sections = get_sidepanel_sections("CRM Deal", "Inbox Panel")
		self.assertEqual([section["name"] for section in sections], ["deal_section"])
		self.assertEqual(sections[0]["columns"][0]["fields"][0]["fieldname"], "status")
		self.assertNotIn("is_default", sections[0])

	def test_follows_the_side_panel_until_saved(self):
		changed = [{**DEAL_SIDE_PANEL[1], "label": "Deal facts"}]
		set_site_layout("CRM Deal", "Side Panel", changed)
		[section] = get_form_layout("CRM Deal", "Inbox Panel")["sections"]
		self.assertEqual(section["label"], "Deal facts")

	def test_saving_it_leaves_the_side_panel_alone(self):
		[section] = get_form_layout("CRM Deal", "Inbox Panel")["sections"]
		section["label"] = "In the Inbox"
		section["columns"][0]["fields"] = ["deal_value"]
		saved = save_form_layout("CRM Deal", "Inbox Panel", sections=[section])
		self.assertFalse(saved["is_default"])
		self.assertEqual(get_site_layout("CRM Deal", "Side Panel"), DEAL_SIDE_PANEL)
		inbox = get_sidepanel_sections("CRM Deal", "Inbox Panel")
		self.assertEqual([s["label"] for s in inbox], ["In the Inbox"])
		self.assertEqual([f["fieldname"] for f in inbox[0]["columns"][0]["fields"]], ["deal_value"])
		side = get_sidepanel_sections("CRM Deal")
		self.assertEqual([s["name"] for s in side], ["contacts_section", "deal_section"])
		self.assertIn("Inbox Panel", get_layout_parts("CRM Deal")["changed"])

	def test_saving_it_unchanged_stores_nothing(self):
		# a Save that changed only field properties sends the sections as they were
		sections = get_form_layout("CRM Deal", "Inbox Panel")["sections"]
		saved = save_form_layout("CRM Deal", "Inbox Panel", sections=sections)
		self.assertTrue(saved["is_default"])
		self.assertIsNone(get_site_layout("CRM Deal", "Inbox Panel"))
		set_site_layout("CRM Deal", "Side Panel", [{**DEAL_SIDE_PANEL[1], "label": "Deal facts"}])
		self.assertEqual(get_form_layout("CRM Deal", "Inbox Panel")["sections"][0]["label"], "Deal facts")

	def test_forecasting_adds_and_removes_its_section(self):
		[section] = get_form_layout("CRM Deal", "Inbox Panel")["sections"]
		save_form_layout("CRM Deal", "Inbox Panel", sections=[{**section, "label": "Inbox"}])
		settings = frappe.get_single("FCRM Settings")
		if settings.enable_forecasting:
			settings.enable_forecasting = 0
			settings.save()
		settings.enable_forecasting = 1
		settings.save()
		names = [s.get("name") for s in get_site_layout("CRM Deal", "Inbox Panel")]
		self.assertIn("forecasted_sales_section", names)
		settings.enable_forecasting = 0
		settings.save()
		names = [s.get("name") for s in get_site_layout("CRM Deal", "Inbox Panel")]
		self.assertNotIn("forecasted_sales_section", names)

	def test_saving_the_side_panel_leaves_a_saved_inbox_panel_alone(self):
		[section] = get_form_layout("CRM Deal", "Inbox Panel")["sections"]
		save_form_layout("CRM Deal", "Inbox Panel", sections=[{**section, "label": "Inbox"}])
		[side] = get_form_layout("CRM Deal", "Side Panel")["sections"]
		save_form_layout("CRM Deal", "Side Panel", sections=[{**side, "label": "Side"}])
		self.assertEqual(get_form_layout("CRM Deal", "Inbox Panel")["sections"][0]["label"], "Inbox")

	def test_reset_puts_the_fallback_back(self):
		[section] = get_form_layout("CRM Deal", "Inbox Panel")["sections"]
		save_form_layout("CRM Deal", "Inbox Panel", sections=[{**section, "label": "Inbox"}])
		layout = reset_form_layout("CRM Deal", "Inbox Panel")
		self.assertTrue(layout["is_default"])
		self.assertIsNone(get_site_layout("CRM Deal", "Inbox Panel"))
		self.assertEqual(layout["sections"][0]["label"], "Deal")

	def test_fields_layout_reads_it_as_one_tab(self):
		[tab] = get_fields_layout("CRM Deal", "Inbox Panel")
		self.assertEqual([section["name"] for section in tab["sections"]], ["deal_section"])

	def test_only_a_lead_and_a_deal_have_one(self):
		self.assertEqual(get_form_layout("CRM Lead", "Inbox Panel")["part"], "Inbox Panel")
		self.assertRaises(frappe.ValidationError, get_form_layout, "CRM Task", "Inbox Panel")
		self.assertRaises(frappe.ValidationError, save_form_layout, "CRM Task", "Inbox Panel", sections=[])
		self.assertRaises(frappe.ValidationError, reset_form_layout, "Contact", "Inbox Panel")
		self.assertRaises(frappe.ValidationError, get_sidepanel_sections, "CRM Task", "Inbox Panel")
		self.assertRaises(frappe.ValidationError, get_fields_layout, "CRM Task", "Inbox Panel")
		row = frappe.get_doc(
			{"doctype": "CRM Fields Layout", "dt": "Contact", "type": "Inbox Panel", "layout": "[]"}
		)
		self.assertRaises(frappe.ValidationError, row.insert)
		self.assertNotIn("Inbox Panel", get_own_parts("CRM Task"))
		self.assertIn("Inbox Panel", get_own_parts("CRM Deal"))

	def test_a_sales_user_reads_it_and_cannot_save_it(self):
		frappe.set_user(make_user("inbox-panel-user@example.com", "Sales User"))
		self.assertEqual(get_section_names(get_form_layout("CRM Deal", "Inbox Panel")), ["deal_section"])
		self.assertTrue(get_sidepanel_sections("CRM Deal", "Inbox Panel"))
		with self.assertRaises(frappe.PermissionError):
			save_form_layout("CRM Deal", "Inbox Panel", sections=[])
		with self.assertRaises(frappe.PermissionError):
			reset_form_layout("CRM Deal", "Inbox Panel")
		frappe.set_user("Administrator")
		self.assertIsNone(get_site_layout("CRM Deal", "Inbox Panel"))
