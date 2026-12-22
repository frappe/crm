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


DEAL_TOP = ["sla", "contacts_section"]
DEAL_BOTTOM = ["tasks", "other_deals"]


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
		self.assertEqual(get_section_names(layout), [*DEAL_TOP, "deal_section", *DEAL_BOTTOM])
		self.assertEqual(get_field_sections(layout)[0]["columns"][0]["fields"], ["status", "deal_owner"])
		sections = get_sidepanel_sections("CRM Deal", "Inbox Panel")
		self.assertEqual([section["name"] for section in sections], [*DEAL_TOP, "deal_section", *DEAL_BOTTOM])
		self.assertEqual(sections[2]["columns"][0]["fields"][0]["fieldname"], "status")
		self.assertNotIn("is_default", sections[2])

	def test_follows_the_side_panel_until_saved(self):
		changed = [{**DEAL_SIDE_PANEL[1], "label": "Deal facts"}]
		set_site_layout("CRM Deal", "Side Panel", changed)
		[section] = get_field_sections(get_form_layout("CRM Deal", "Inbox Panel"))
		self.assertEqual(section["label"], "Deal facts")

	def test_saving_it_leaves_the_side_panel_alone(self):
		[section] = get_field_sections(get_form_layout("CRM Deal", "Inbox Panel"))
		section["label"] = "In the Inbox"
		section["columns"][0]["fields"] = ["deal_value"]
		saved = save_form_layout("CRM Deal", "Inbox Panel", sections=[section])
		self.assertFalse(saved["is_default"])
		self.assertEqual(get_site_layout("CRM Deal", "Side Panel"), DEAL_SIDE_PANEL)
		inbox = [s for s in get_sidepanel_sections("CRM Deal", "Inbox Panel") if not s.get("block")]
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
		self.assertEqual(
			get_field_sections(get_form_layout("CRM Deal", "Inbox Panel"))[0]["label"], "Deal facts"
		)

	def test_forecasting_adds_and_removes_its_section(self):
		[section] = get_field_sections(get_form_layout("CRM Deal", "Inbox Panel"))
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
		[section] = get_field_sections(get_form_layout("CRM Deal", "Inbox Panel"))
		save_form_layout("CRM Deal", "Inbox Panel", sections=[{**section, "label": "Inbox"}])
		[side] = get_form_layout("CRM Deal", "Side Panel")["sections"]
		save_form_layout("CRM Deal", "Side Panel", sections=[{**side, "label": "Side"}])
		self.assertEqual(get_field_sections(get_form_layout("CRM Deal", "Inbox Panel"))[0]["label"], "Inbox")

	def test_reset_puts_the_fallback_back(self):
		[section] = get_field_sections(get_form_layout("CRM Deal", "Inbox Panel"))
		save_form_layout("CRM Deal", "Inbox Panel", sections=[{**section, "label": "Inbox"}])
		layout = reset_form_layout("CRM Deal", "Inbox Panel")
		self.assertTrue(layout["is_default"])
		self.assertIsNone(get_site_layout("CRM Deal", "Inbox Panel"))
		self.assertEqual(get_field_sections(layout)[0]["label"], "Deal")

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
		self.assertEqual(get_section_names(get_form_layout("CRM Deal", "Inbox Panel"))[2], "deal_section")
		self.assertTrue(get_sidepanel_sections("CRM Deal", "Inbox Panel"))
		with self.assertRaises(frappe.PermissionError):
			save_form_layout("CRM Deal", "Inbox Panel", sections=[])
		with self.assertRaises(frappe.PermissionError):
			reset_form_layout("CRM Deal", "Inbox Panel")
		frappe.set_user("Administrator")
		self.assertIsNone(get_site_layout("CRM Deal", "Inbox Panel"))


class TestInboxPanelBlocks(IntegrationTestCase):
	"""The Inbox Panel's built-in blocks: in the CRM Fields Layout row among the field sections."""

	def setUp(self):
		frappe.set_user("Administrator")
		set_site_layout("CRM Deal", "Side Panel", DEAL_SIDE_PANEL)
		reset_form_layout("CRM Deal", "Inbox Panel")
		reset_form_layout("CRM Lead", "Inbox Panel")

	def test_blocks_sit_in_their_default_places(self):
		layout = get_form_layout("CRM Deal", "Inbox Panel")
		self.assertEqual(get_section_names(layout), [*DEAL_TOP, "deal_section", *DEAL_BOTTOM])
		self.assertEqual(
			layout["sections"][0], {"name": "sla", "label": "SLA", "block": True, "hidden": False}
		)
		lead = get_section_names(get_form_layout("CRM Lead", "Inbox Panel"))
		self.assertEqual(lead[:2], ["sla", "person"])
		self.assertEqual(lead[-1], "tasks")
		self.assertNotIn("contacts_section", lead)
		self.assertNotIn("other_deals", lead)

	def test_a_row_without_blocks_draws_them_in_their_default_places(self):
		# a row saved before blocks were stored (#4409)
		set_site_layout("CRM Deal", "Inbox Panel", [{**DEAL_SIDE_PANEL[1], "label": "Inbox"}])
		layout = get_form_layout("CRM Deal", "Inbox Panel")
		self.assertFalse(layout["is_default"])
		self.assertEqual(get_section_names(layout), [*DEAL_TOP, "deal_section", *DEAL_BOTTOM])

	def test_stored_order_and_hidden_round_trip(self):
		sections = get_form_layout("CRM Deal", "Inbox Panel")["sections"]
		by_name = {section["name"]: section for section in sections}
		by_name["other_deals"]["hidden"] = True
		order = ["tasks", "sla", "deal_section", "other_deals", "contacts_section"]
		saved = save_form_layout("CRM Deal", "Inbox Panel", sections=[by_name[name] for name in order])
		self.assertFalse(saved["is_default"])
		self.assertEqual(get_section_names(saved), order)
		stored = get_site_layout("CRM Deal", "Inbox Panel")
		self.assertEqual(stored[0], {"name": "tasks"})
		self.assertEqual(stored[3], {"name": "other_deals", "hidden": True})
		self.assertTrue(saved["sections"][3]["hidden"])
		panel = get_sidepanel_sections("CRM Deal", "Inbox Panel")
		self.assertEqual([section["name"] for section in panel], order)
		self.assertEqual([section.get("block", False) for section in panel], [True, True, False, True, True])
		self.assertTrue(panel[3]["hidden"])
		self.assertNotIn("columns", panel[0])

	def test_hiding_a_block_saves_the_row(self):
		sections = get_form_layout("CRM Deal", "Inbox Panel")["sections"]
		sections[0]["hidden"] = True
		save_form_layout("CRM Deal", "Inbox Panel", sections=sections)
		self.assertIn({"name": "sla", "hidden": True}, get_site_layout("CRM Deal", "Inbox Panel"))

	def test_blocks_in_their_default_places_store_nothing(self):
		sections = get_form_layout("CRM Deal", "Inbox Panel")["sections"]
		saved = save_form_layout("CRM Deal", "Inbox Panel", sections=sections)
		self.assertTrue(saved["is_default"])
		self.assertIsNone(get_site_layout("CRM Deal", "Inbox Panel"))

	def test_saving_without_blocks_keeps_them_in_place(self):
		# Edit fields sends only the field sections
		sections = get_form_layout("CRM Deal", "Inbox Panel")["sections"]
		save_form_layout("CRM Deal", "Inbox Panel", sections=[sections[3], *sections[:3], sections[4]])
		[field_section] = get_field_sections(get_form_layout("CRM Deal", "Inbox Panel"))
		save_form_layout("CRM Deal", "Inbox Panel", sections=[{**field_section, "label": "Inbox"}])
		layout = get_form_layout("CRM Deal", "Inbox Panel")
		self.assertEqual(get_section_names(layout), ["tasks", *DEAL_TOP, "deal_section", "other_deals"])
		self.assertEqual(get_field_sections(layout)[0]["label"], "Inbox")

	def test_reset_puts_the_blocks_back(self):
		sections = get_form_layout("CRM Deal", "Inbox Panel")["sections"]
		save_form_layout("CRM Deal", "Inbox Panel", sections=list(reversed(sections)))
		layout = reset_form_layout("CRM Deal", "Inbox Panel")
		self.assertEqual(get_section_names(layout), [*DEAL_TOP, "deal_section", *DEAL_BOTTOM])

	def test_refuses_a_block_the_doctype_does_not_have(self):
		for doctype, name in (
			("CRM Deal", "notes"),
			("CRM Deal", "person"),
			("CRM Lead", "contacts_section"),
			("CRM Lead", "other_deals"),
		):
			with self.assertRaises(frappe.ValidationError, msg=f"{doctype} {name}"):
				save_form_layout(doctype, "Inbox Panel", sections=[{"name": name, "block": True}])
		self.assertIsNone(get_site_layout("CRM Lead", "Inbox Panel"))

	def test_refuses_a_block_outside_the_inbox_panel_with_columns_or_twice(self):
		tasks = {"name": "tasks", "block": True}
		column = {"name": "column", "fields": ["status"]}
		with self.assertRaises(frappe.ValidationError):
			save_form_layout("CRM Deal", "Side Panel", sections=[tasks])
		with self.assertRaises(frappe.ValidationError):
			save_form_layout("CRM Deal", "Inbox Panel", sections=[{**tasks, "columns": [column]}])
		with self.assertRaises(frappe.ValidationError):
			save_form_layout("CRM Deal", "Inbox Panel", sections=[tasks, tasks])
		with self.assertRaises(frappe.ValidationError):
			save_form_layout("CRM Deal", "Inbox Panel", sections=[{"name": "tasks", "columns": [column]}])

	def test_refuses_a_bad_block_before_making_a_field(self):
		new_field = {"key": "new-1", "label": "Panel Block Probe", "fieldtype": "Data"}
		with self.assertRaises(frappe.ValidationError):
			save_form_layout(
				"CRM Deal", "Inbox Panel", new_fields=[new_field], sections=[{"name": "notes", "block": True}]
			)
		self.assertFalse(frappe.db.exists("Custom Field", {"dt": "CRM Deal", "label": "Panel Block Probe"}))

	def test_forecasting_goes_below_the_top_blocks(self):
		sections = get_form_layout("CRM Deal", "Inbox Panel")["sections"]
		sections[0]["hidden"] = True
		save_form_layout("CRM Deal", "Inbox Panel", sections=sections)
		settings = frappe.get_single("FCRM Settings")
		if settings.enable_forecasting:
			settings.enable_forecasting = 0
			settings.save()
		settings.enable_forecasting = 1
		settings.save()
		names = get_section_names(get_form_layout("CRM Deal", "Inbox Panel"))
		self.assertEqual(names[:3], [*DEAL_TOP, "forecasted_sales_section"])
		settings.enable_forecasting = 0
		settings.save()


def get_field_sections(layout: dict) -> list[dict]:
	return [section for section in layout["sections"] if not section.get("block")]
