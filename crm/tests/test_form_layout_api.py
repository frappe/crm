import json

import frappe
from frappe.tests import IntegrationTestCase

from crm.api.customize import get_form_layout, reset_form_layout, save_form_layout
from crm.api.customize.ui import get_child_tables, get_link_targets
from crm.api.record.fields_layout import get_fields_layout
from crm.form_layout import fields as form_fields
from crm.form_layout.app_layout import get_app_layout
from crm.form_layout.site_layout import PARTS, get_layout
from crm.form_layout.store import FormLayoutStore

DEAL_SIDE_PANEL = [
	{"label": "Contacts", "name": "contacts_section", "opened": True, "editable": False, "contacts": []},
	{
		"label": "Deal",
		"name": "deal_section",
		"opened": True,
		"columns": [{"name": "deal_column", "fields": ["status", "deal_owner"]}],
	},
]
DEAL_DETAILS = [
	{
		"name": "first_tab",
		"label": "Overview",
		"sections": [
			{
				"name": "deal_section",
				"label": "Deal",
				"collapsible": True,
				"columns": [
					{"name": "left", "fields": ["status"]},
					{"name": "right", "fields": ["deal_owner"]},
				],
			}
		],
	},
	{
		"name": "second_tab",
		"label": "More",
		"sections": [
			{"name": "more_section", "label": "More", "columns": [{"name": "c", "fields": ["website"]}]}
		],
	},
]


class TestFormLayoutApi(IntegrationTestCase):
	@classmethod
	def setUpClass(cls):
		super().setUpClass()
		cls.site_layouts = {
			type: frappe.db.get_value("CRM Fields Layout", {"dt": "CRM Deal", "type": type}, "layout")
			for type in ("Side Panel", "Data Fields")
		}

	def setUp(self):
		frappe.set_user("Administrator")
		self.store_layout("Side Panel", DEAL_SIDE_PANEL)
		self.store_layout("Data Fields", DEAL_DETAILS)

	def tearDown(self):
		frappe.set_user("Administrator")
		frappe.db.rollback()

	def undo_committed_changes(self):
		"""A new Custom Field alters the table, which commits: put the site's field and layouts back."""
		if name := frappe.db.exists(
			"Custom Field", {"dt": "CRM Deal", "fieldname": "custom_form_layout_test_kind"}
		):
			frappe.delete_doc("Custom Field", name)
		for type, layout in self.site_layouts.items():
			filters = {"dt": "CRM Deal", "type": type}
			if layout is None:
				frappe.db.delete("CRM Fields Layout", filters)
			else:
				frappe.db.set_value("CRM Fields Layout", filters, "layout", layout)
		frappe.db.commit()  # nosemgrep
		frappe.clear_cache(doctype="CRM Deal")

	def store_layout(self, type, layout):
		FormLayoutStore("CRM Deal", "Side Panel" if type == "Side Panel" else "Details").write(
			json.dumps(layout)
		)

	def stored(self, type):
		"""The layout CRM Deal draws: the site's, else the app file's."""
		return get_layout("CRM Deal", PARTS[type])

	def test_details_come_as_plain_sections_with_their_tab(self):
		layout = get_form_layout("CRM Deal", "Details")

		self.assertFalse(layout["is_default"])
		self.assertEqual(
			layout["tabs"],
			[{"name": "first_tab", "label": "Overview"}, {"name": "second_tab", "label": "More"}],
		)
		self.assertEqual([s["tab"] for s in layout["sections"]], ["first_tab", "second_tab"])
		# no `collapsible` key draws collapsible, as the page's FormLayoutSection does
		self.assertTrue(all(s["collapsible"] for s in layout["sections"]))
		self.assertEqual(
			layout["sections"][0]["columns"],
			[
				{"name": "left", "label": "", "fields": ["status"]},
				{"name": "right", "label": "", "fields": ["deal_owner"]},
			],
		)

	def test_fields_carry_the_properties_the_dialog_edits(self):
		fields = {field["fieldname"]: field for field in get_form_layout("CRM Deal", "Details")["fields"]}

		self.assertNotIn("Section Break", {field["fieldtype"] for field in fields.values()})
		self.assertEqual(
			set(fields["status"]),
			{
				"fieldname",
				"fieldtype",
				"options",
				"hidden",
				"is_custom_field",
				"can_delete",
				"cannot_delete_reason",
				"allowed_fieldtypes",
				*form_fields.MORE_PROPERTIES,
				"label",
				"reqd",
				"read_only",
				"default",
				"description",
				"depends_on",
				"mandatory_depends_on",
				"read_only_depends_on",
			},
		)

	def test_side_panel_shows_only_field_sections_and_keeps_the_others_in_place(self):
		layout = get_form_layout("CRM Deal", "Side Panel")
		self.assertEqual([s["name"] for s in layout["sections"]], ["deal_section"])

		section = layout["sections"][0]
		section["collapsed"] = True
		section["label"] = "The deal"
		new = {
			"name": "money",
			"label": "Money",
			"collapsed": False,
			"columns": [{"name": "m", "fields": ["probability"]}],
		}
		save_form_layout("CRM Deal", "Side Panel", sections=[new, section])

		stored = self.stored("Side Panel")
		self.assertEqual([s["name"] for s in stored], ["contacts_section", "money", "deal_section"])
		self.assertEqual(stored[0]["contacts"], [])
		self.assertIs(stored[2]["opened"], False)
		self.assertEqual(stored[2]["label"], "The deal")

	def test_details_save_keeps_tabs_and_keys_it_does_not_edit(self):
		layout = get_form_layout("CRM Deal", "Details")
		first, second = layout["sections"]
		first["columns"][0]["label"] = "Stage"
		first["columns"][1]["fields"].append("website")
		second["columns"][0]["fields"] = []
		added = {
			"name": "new_one",
			"label": "New",
			"tab": "first_tab",
			"columns": [{"name": "n", "fields": []}],
		}

		save_form_layout("CRM Deal", "Details", sections=[first, added, second], tabs=layout["tabs"])

		stored = self.stored("Data Fields")
		self.assertEqual([tab["name"] for tab in stored], ["first_tab", "second_tab"])
		self.assertEqual([s["name"] for s in stored[0]["sections"]], ["deal_section", "new_one"])
		self.assertTrue(stored[0]["sections"][0]["collapsible"])
		self.assertEqual(stored[0]["sections"][0]["columns"][0]["label"], "Stage")
		self.assertEqual(stored[0]["sections"][0]["columns"][1]["fields"], ["deal_owner", "website"])
		self.assertFalse(stored[0]["sections"][1]["hideLabel"])

	def test_a_section_comes_with_hidden_and_its_condition(self):
		won = 'eval:doc.status == "Won"'
		details = json.loads(json.dumps(DEAL_DETAILS))
		details[0]["sections"][0]["depends_on"] = won
		details[1]["sections"][0]["hidden"] = True
		self.store_layout("Data Fields", details)

		first, second = get_form_layout("CRM Deal", "Details")["sections"]

		self.assertEqual((first["hidden"], first["depends_on"]), (False, won))
		self.assertEqual((second["hidden"], second["depends_on"]), (True, ""))

	def test_a_section_saves_hidden_and_its_condition_and_drops_them_when_cleared(self):
		won = 'eval:doc.status == "Won"'
		layout = get_form_layout("CRM Deal", "Details")
		first, second = layout["sections"]
		first["depends_on"] = won
		second["hidden"] = True
		tabs = layout["tabs"]

		save_form_layout("CRM Deal", "Details", sections=[first, second], tabs=tabs)

		stored = self.stored("Data Fields")
		self.assertEqual(stored[0]["sections"][0]["depends_on"], won)
		self.assertNotIn("hidden", stored[0]["sections"][0])
		self.assertIs(stored[1]["sections"][0]["hidden"], True)
		self.assertNotIn("depends_on", stored[1]["sections"][0])

		first["depends_on"] = ""
		second["hidden"] = False
		save_form_layout("CRM Deal", "Details", sections=[first, second], tabs=tabs)

		stored = self.stored("Data Fields")
		self.assertNotIn("depends_on", stored[0]["sections"][0])
		self.assertNotIn("hidden", stored[1]["sections"][0])

	def test_a_section_sent_without_hidden_or_a_condition_keeps_them(self):
		details = json.loads(json.dumps(DEAL_DETAILS))
		details[0]["sections"][0].update(hidden=True, depends_on="eval:doc.probability > 50")
		self.store_layout("Data Fields", details)
		layout = get_form_layout("CRM Deal", "Details")
		first, second = layout["sections"]
		del first["hidden"], first["depends_on"]

		save_form_layout("CRM Deal", "Details", sections=[first, second], tabs=layout["tabs"])

		section = self.stored("Data Fields")[0]["sections"][0]
		self.assertIs(section["hidden"], True)
		self.assertEqual(section["depends_on"], "eval:doc.probability > 50")

	def test_a_side_panel_section_saves_its_condition(self):
		[section] = get_form_layout("CRM Deal", "Side Panel")["sections"]
		section["depends_on"] = 'eval:doc.status == "Won"'

		save_form_layout("CRM Deal", "Side Panel", sections=[section])

		self.assertEqual(self.stored("Side Panel")[1]["depends_on"], 'eval:doc.status == "Won"')

	def save_condition_as(self, user, condition):
		layout = get_form_layout("CRM Deal", "Details")
		first, second = layout["sections"]
		first["depends_on"] = condition
		frappe.set_user(user)
		try:
			save_form_layout("CRM Deal", "Details", sections=[first, second], tabs=layout["tabs"])
		finally:
			frappe.set_user("Administrator")
		return self.stored("Data Fields")[0]["sections"][0].get("depends_on")

	def test_a_sales_manager_saves_any_condition(self):
		manager = make_user("layout-sales-manager@example.com", "Sales Manager")
		for condition in (
			"status",
			'eval:doc.status == "Won" && doc.probability > 50',
			'eval:!["Lost", "Junk"].includes(doc.status) || doc.lost_reason',
			"eval:doc.contacts?.length",
			'eval:in_list(["Won"], doc.status)',
		):
			self.assertEqual(self.save_condition_as(manager, condition), condition)

	def save_row_as(self, user, condition):
		"""Save the layout row as `user`, as a role a site lets write layouts would."""
		frappe.set_user(user)
		try:
			row = frappe.get_doc("CRM Fields Layout", {"dt": "CRM Deal", "type": "Data Fields"})
			details = json.loads(row.layout)
			details[0]["sections"][0]["depends_on"] = condition
			row.layout = json.dumps(details)
			row.save(ignore_permissions=True)
		finally:
			frappe.set_user("Administrator")

	def test_another_role_saves_only_conditions_the_record_page_reads(self):
		user = make_user("layout-sales-user@example.com", "Sales User")
		self.save_row_as(user, 'eval:["Won", "Lost"].includes(doc.status)')
		for condition in ('eval:fetch("/x")', "eval:doc.status = 'Won'", "eval:window.name"):
			with self.assertRaises(frappe.PermissionError, msg=condition):
				self.save_row_as(user, condition)

	def test_another_role_keeps_a_condition_a_manager_saved(self):
		user = make_user("layout-sales-user@example.com", "Sales User")
		script = 'eval:in_list(["Won"], doc.status)'
		self.assertEqual(self.save_condition_as("Administrator", script), script)

		self.save_row_as(user, script)
		self.assertEqual(self.stored("Data Fields")[0]["sections"][0]["depends_on"], script)
		with self.assertRaises(frappe.PermissionError):
			self.save_row_as(user, 'eval:in_list(["Lost"], doc.status)')

	def test_the_record_page_gets_the_section_condition(self):
		won = 'eval:doc.status == "Won"'
		layout = get_form_layout("CRM Deal", "Details")
		first, second = layout["sections"]
		first["depends_on"] = won
		second["hidden"] = True
		save_form_layout("CRM Deal", "Details", sections=[first, second], tabs=layout["tabs"])

		tabs = get_fields_layout("CRM Deal", "Data Fields")

		self.assertEqual(tabs[0]["sections"][0]["depends_on"], won)
		self.assertIs(tabs[1]["sections"][0]["hidden"], True)

	def test_deals_shipped_quick_entry_has_hidden_sections(self):
		sections = get_form_layout("CRM Deal", "Quick Entry", default=True)["sections"]

		hidden = [section["name"] for section in sections if section["hidden"]]
		self.assertEqual(hidden, ["organization_section", "contact_section"])

	def test_tabs_keep_the_order_given_not_the_sections_order(self):
		layout = get_form_layout("CRM Deal", "Details")
		first, second = layout["sections"]
		tabs = list(reversed(layout["tabs"]))

		save_form_layout("CRM Deal", "Details", sections=[first, second], tabs=tabs)

		stored = self.stored("Data Fields")
		self.assertEqual([tab["name"] for tab in stored], ["second_tab", "first_tab"])
		self.assertEqual([s["name"] for s in stored[0]["sections"]], ["more_section"])
		self.assertEqual([s["name"] for s in stored[1]["sections"]], ["deal_section"])

	def test_a_tab_with_no_sections_is_kept(self):
		layout = get_form_layout("CRM Deal", "Details")
		first, _second = layout["sections"]
		tabs = [*layout["tabs"], {"name": "empty_tab", "label": "Later"}]

		save_form_layout("CRM Deal", "Details", sections=[first], tabs=tabs)

		self.assertEqual(
			[(tab["name"], tab.get("label"), len(tab["sections"])) for tab in self.stored("Data Fields")],
			[("first_tab", "Overview", 1), ("second_tab", "More", 0), ("empty_tab", "Later", 0)],
		)
		self.assertEqual(
			get_form_layout("CRM Deal", "Details")["tabs"][1:],
			[{"name": "second_tab", "label": "More"}, {"name": "empty_tab", "label": "Later"}],
		)
		self.assertEqual(
			[tab["sections"] for tab in get_fields_layout("CRM Deal", "Data Fields")][1:], [[], []]
		)

	def test_a_renamed_tab_keeps_its_name_and_its_other_keys(self):
		details = json.loads(json.dumps(DEAL_DETAILS))
		details[1]["icon"] = "lucide-star"
		self.store_layout("Data Fields", details)
		layout = get_form_layout("CRM Deal", "Details")
		layout["tabs"][1]["label"] = "Pricing"

		save_form_layout("CRM Deal", "Details", sections=layout["sections"], tabs=layout["tabs"])

		tab = self.stored("Data Fields")[1]
		self.assertEqual((tab["name"], tab["label"], tab["icon"]), ("second_tab", "Pricing", "lucide-star"))

	def test_a_section_lands_in_the_tab_it_names(self):
		layout = get_form_layout("CRM Deal", "Details")
		first, second = layout["sections"]
		first["tab"] = "second_tab"
		lost = {"name": "lost", "label": "", "tab": "no_such_tab", "columns": [{"name": "l", "fields": []}]}

		save_form_layout("CRM Deal", "Details", sections=[second, first, lost], tabs=layout["tabs"])

		stored = self.stored("Data Fields")
		self.assertEqual(stored[0]["sections"], [])
		self.assertEqual([s["name"] for s in stored[1]["sections"]], ["more_section", "deal_section", "lost"])

	def test_sections_saved_without_tabs_keep_the_tabs_they_have(self):
		layout = get_form_layout("CRM Deal", "Details")

		save_form_layout("CRM Deal", "Details", sections=layout["sections"])

		self.assertEqual(
			[(tab["name"], tab["label"]) for tab in self.stored("Data Fields")],
			[("first_tab", "Overview"), ("second_tab", "More")],
		)

	def test_two_tabs_with_one_name_are_refused(self):
		layout = get_form_layout("CRM Deal", "Details")
		tabs = [*layout["tabs"], {"name": "first_tab", "label": "Again"}]

		with self.assertRaises(frappe.ValidationError):
			save_form_layout("CRM Deal", "Details", sections=layout["sections"], tabs=tabs)

	def test_quick_entry_saves_tabs_as_details_does(self):
		FormLayoutStore("CRM Deal", "Quick Entry").write(json.dumps(DEAL_DETAILS))
		layout = get_form_layout("CRM Deal", "Quick Entry")
		first, second = layout["sections"]
		second["tab"] = "first_tab"
		tabs = [{"name": "new_tab", "label": "Extra"}, *layout["tabs"]]
		tabs[1]["label"] = "Main"

		save_form_layout("CRM Deal", "Quick Entry", sections=[first, second], tabs=tabs)

		stored = json.loads(
			frappe.db.get_value("CRM Fields Layout", {"dt": "CRM Deal", "type": "Quick Entry"}, "layout")
		)
		self.assertEqual(
			[(tab["name"], tab.get("label"), [s["name"] for s in tab["sections"]]) for tab in stored],
			[
				("new_tab", "Extra", []),
				("first_tab", "Main", ["deal_section", "more_section"]),
				("second_tab", "More", []),
			],
		)

	def test_field_changes_become_property_setters(self):
		save_form_layout(
			"CRM Deal", "Details", fields={"website": {"reqd": 1, "label": "Web", "description": "Main site"}}
		)

		self.assertEqual(
			frappe.db.get_value(
				"Property Setter",
				{"doc_type": "CRM Deal", "field_name": "website", "property": "reqd"},
				"value",
			),
			"1",
		)
		field = frappe.get_meta("CRM Deal").get_field("website")
		self.assertEqual((field.label, field.reqd, field.description), ("Web", 1, "Main site"))

		save_form_layout("CRM Deal", "Details", fields={"website": {"reqd": 0}})
		self.assertEqual(frappe.get_meta("CRM Deal").get_field("website").reqd, 0)

	def test_a_new_field_is_a_custom_field_placed_where_the_sections_name_it(self):
		self.addCleanup(self.undo_committed_changes)
		layout = get_form_layout("CRM Deal", "Details")
		layout["sections"][0]["columns"][0]["fields"].append("new:1")
		new_field = {
			"key": "new:1",
			"label": "Form Layout Test Kind",
			"fieldtype": "Select",
			"options": "\nAuto\nManual",
		}

		saved = save_form_layout(
			"CRM Deal", "Details", sections=layout["sections"], tabs=layout["tabs"], new_fields=[new_field]
		)

		self.assertEqual(
			saved["sections"][0]["columns"][0]["fields"], ["status", "custom_form_layout_test_kind"]
		)
		custom = frappe.get_doc(
			"Custom Field", {"dt": "CRM Deal", "fieldname": "custom_form_layout_test_kind"}
		)
		self.assertEqual(custom.options, "\nAuto\nManual")

		save_form_layout("CRM Deal", "Details", fields={"custom_form_layout_test_kind": {"reqd": 1}})
		self.assertEqual(frappe.db.get_value("Custom Field", custom.name, "reqd"), 1)

	def test_a_new_field_can_be_a_code_field(self):
		self.addCleanup(self.undo_committed_changes)
		new_field = {"key": "new:1", "label": "Form Layout Test Kind", "fieldtype": "Code"}

		save_form_layout("CRM Deal", "Details", new_fields=[new_field])

		self.assertEqual(
			frappe.get_meta("CRM Deal").get_field("custom_form_layout_test_kind").fieldtype, "Code"
		)

	def test_a_new_field_can_be_every_type_with_its_setting(self):
		self.addCleanup(self.undo_test_fields)
		new_fields = [
			{"label": "Form Layout Test Kind", "fieldtype": "Select", "options": "\nCRM Lead\nCRM Deal"},
			{"label": "Form Layout Test Rows", "fieldtype": "Table", "options": "CRM Products"},
			{"label": "Form Layout Test Tags", "fieldtype": "Table MultiSelect", "options": "CRM Contacts"},
			{
				"label": "Form Layout Test Record",
				"fieldtype": "Dynamic Link",
				"options": "custom_form_layout_test_kind",
			},
			{"label": "Form Layout Test File", "fieldtype": "Attach Image"},
			{
				"label": "Form Layout Test Image",
				"fieldtype": "Image",
				"options": "custom_form_layout_test_file",
			},
			{"label": "Form Layout Test Note", "fieldtype": "HTML", "options": "<p>Ask first</p>"},
			{
				"label": "Form Layout Test Fetched",
				"fieldtype": "Read Only",
				"fetch_from": "organization.website",
			},
			{"label": "Form Layout Test Heading", "fieldtype": "Heading"},
			{"label": "Form Layout Test Button", "fieldtype": "Button", "button_color": "Primary"},
			{"label": "Form Layout Test Gallery", "fieldtype": "Attachment Gallery"},
			{"label": "Form Layout Test Signature", "fieldtype": "Signature"},
			{"label": "Form Layout Test Barcode", "fieldtype": "Barcode", "options": '{"format": "EAN13"}'},
		]

		save_form_layout(
			"CRM Deal", "Details", new_fields=[{"key": f"new:{n}", **f} for n, f in enumerate(new_fields)]
		)

		meta = frappe.get_meta("CRM Deal")
		for new_field in new_fields:
			with self.subTest(fieldtype=new_field["fieldtype"]):
				field = meta.get_field(frappe.scrub("custom_" + new_field["label"]))
				self.assertEqual(field.fieldtype, new_field["fieldtype"])
				self.assertEqual(field.options or "", new_field.get("options", ""))
		self.assertEqual(meta.get_field("custom_form_layout_test_fetched").fetch_from, "organization.website")
		self.assertEqual(meta.get_field("custom_form_layout_test_button").button_color, "Primary")

	def test_a_new_field_frappe_would_refuse_is_refused_by_name(self):
		refused = [
			("Details", {"fieldtype": "Vue Component"}, "cannot be of type"),
			("Details", {"fieldtype": "Section Break"}, "cannot be of type"),
			("Details", {"fieldtype": "Table"}, "Choose the table"),
			("Details", {"fieldtype": "Table MultiSelect"}, "Choose the table"),
			("Details", {"fieldtype": "Dynamic Link"}, "Choose the field"),
			("Details", {"fieldtype": "Link"}, "Choose what"),
			("Quick Entry", {"fieldtype": "Attachment Gallery"}, "Quick entry"),
			("Details", {"fieldtype": "Text", "unique": 1}, "cannot be unique"),
			("Details", {"fieldtype": "Float", "precision": "9"}, "between 1 and 6"),
		]
		for part, new_field, message in refused:
			with (
				self.subTest(part=part, **new_field),
				self.assertRaisesRegex(frappe.ValidationError, message),
			):
				save_form_layout(
					"CRM Deal", part, new_fields=[{"key": "k", "label": "Test Refused", **new_field}]
				)

	def test_a_tables_row_cannot_get_a_table(self):
		for fieldtype in ("Table", "Table MultiSelect"):
			with self.subTest(fieldtype=fieldtype), self.assertRaisesRegex(frappe.ValidationError, "row"):
				save_form_layout(
					"CRM Products",
					"Grid Row",
					parent_doctype="CRM Deal",
					new_fields=[
						{"key": "k", "label": "Rows", "fieldtype": fieldtype, "options": "CRM Contacts"}
					],
				)

	def test_unique_and_precision_changes_are_checked(self):
		with self.assertRaisesRegex(frappe.ValidationError, "cannot be unique"):
			save_form_layout("CRM Deal", "Details", fields={"probability": {"unique": 1}})
		with self.assertRaisesRegex(frappe.ValidationError, "between 1 and 6"):
			save_form_layout("CRM Deal", "Details", fields={"probability": {"precision": "0"}})

	def undo_test_fields(self):
		for name in frappe.get_all(
			"Custom Field",
			{"dt": "CRM Deal", "fieldname": ["like", "custom_form_layout_test%"]},
			pluck="name",
		):
			frappe.delete_doc("Custom Field", name)
		self.undo_committed_changes()

	def test_properties_outside_the_dialog_are_refused(self):
		with self.assertRaises(frappe.ValidationError):
			save_form_layout("CRM Deal", "Details", fields={"website": {"fieldtype": "Int"}})

	def test_reset_puts_back_the_layout_crm_ships(self):
		for doctype in ("CRM Deal", "CRM Lead"):
			for part, type in (("Details", "Data Fields"), ("Side Panel", "Side Panel")):
				with self.subTest(doctype=doctype, part=part):
					FormLayoutStore(doctype, part).write(json.dumps(DEAL_SIDE_PANEL))
					shipped = get_app_layout(doctype, part)

					layout = reset_form_layout(doctype, part)

					# the site keeps no copy: the app file draws
					self.assertFalse(frappe.db.exists("CRM Fields Layout", {"dt": doctype, "type": type}))
					self.assertTrue(layout["is_default"])
					self.assertEqual(get_layout(doctype, part), shipped)
					self.assertEqual(get_section_names(layout), get_section_names_of(shipped))
					# Reset in the editor shows what Save then stores; a layout with no tabs gets a new tab name each time
					default = get_form_layout(doctype, part, default=True)
					self.assertEqual(without_tab(default), without_tab(layout))

	def test_deal_side_panel_reset_keeps_contacts(self):
		reset_form_layout("CRM Deal", "Side Panel")

		self.assertEqual(self.stored("Side Panel")[0]["name"], "contacts_section")
		self.assertEqual(
			get_section_names(get_form_layout("CRM Deal", "Side Panel")),
			["lost_reason_section", "organization_section"],
		)

	def test_reset_without_a_shipped_layout_removes_the_saved_one(self):
		for part, type in (("Details", "Data Fields"), ("Side Panel", "Side Panel")):
			with self.subTest(part=part):
				FormLayoutStore("CRM Task", part).write(json.dumps(DEAL_SIDE_PANEL))
				default = get_form_layout("CRM Task", part, default=True)

				layout = reset_form_layout("CRM Task", part)

				self.assertFalse(frappe.db.exists("CRM Fields Layout", {"dt": "CRM Task", "type": type}))
				self.assertTrue(layout["is_default"])
				# Details draws from the doctype's fields, under new section names each time
				self.assertEqual(get_fieldnames(layout), get_fieldnames(default))

	def test_with_nothing_saved_the_editor_shows_what_the_page_draws(self):
		frappe.db.delete("CRM Fields Layout", {"dt": "CRM Task"})
		# the desktop record page hides the default side panel field sections until a layout is saved
		self.assertEqual(get_form_layout("CRM Task", "Side Panel", default=True)["sections"], [])
		details = get_form_layout("CRM Task", "Details", default=True)
		self.assertIn("title", get_fieldnames(details))

	def test_a_sales_manager_saves_the_layout_but_not_field_changes(self):
		user = make_user("form-layout-manager@example.com", "Sales Manager")
		frappe.set_user(user)
		layout = get_form_layout("CRM Deal", "Side Panel")
		self.assertFalse(layout["can_change_fields"])

		save_form_layout("CRM Deal", "Side Panel", sections=layout["sections"])
		with self.assertRaises(frappe.PermissionError):
			save_form_layout("CRM Deal", "Side Panel", fields={"website": {"reqd": 1}})

	def test_a_sales_user_cannot_save(self):
		frappe.set_user(make_user("form-layout-user@example.com", "Sales User"))

		with self.assertRaises(frappe.PermissionError):
			save_form_layout("CRM Deal", "Side Panel", sections=[])

	def test_link_targets_list_crm_types_first_by_label(self):
		result = get_link_targets("", limit=200)
		targets = result["targets"]

		crm = [t for t in targets if t["is_crm"]]
		self.assertEqual(targets[: len(crm)], crm)
		self.assertIn({"name": "CRM Organization", "label": "Organization", "is_crm": True}, targets)
		self.assertFalse(any(t["name"] == "CRM Products" for t in targets), "child tables are not targets")
		self.assertTrue(get_link_targets("", limit=1)["has_more"])

	def test_child_tables_list_tables_only_and_link_ones_for_multiselect(self):
		tables = [t["name"] for t in get_child_tables("", limit=200)["targets"]]
		self.assertIn("CRM Products", tables)
		self.assertIn("CRM Holiday", tables)
		self.assertNotIn("CRM Deal", tables)

		with_link = get_child_tables("CRM", limit=200, has_link_field=True)["targets"]
		self.assertIn({"name": "CRM Products", "label": "Products", "is_crm": True}, with_link)
		self.assertNotIn("CRM Holiday", [t["name"] for t in with_link], "it has no Link field")
		self.assertEqual(len({t["name"] for t in with_link}), len(with_link), "one row per table")
		self.assertTrue(get_child_tables("", limit=1)["has_more"])


def make_user(email, role):
	if not frappe.db.exists("User", email):
		frappe.get_doc(
			{"doctype": "User", "email": email, "first_name": role, "send_welcome_email": 0}
		).insert(ignore_permissions=True)
	user = frappe.get_doc("User", email)
	user.add_roles(role)
	return email


def get_section_names(layout: dict) -> list[str]:
	return [section["name"] for section in layout["sections"]]


def without_tab(layout: dict) -> list[dict]:
	return [{**section, "tab": None} for section in layout["sections"]]


def get_fieldnames(layout: dict) -> list[str]:
	return [
		name for section in layout["sections"] for column in section["columns"] for name in column["fields"]
	]


def get_section_names_of(stored: list[dict]) -> list[str]:
	"""Field section names of a stored layout, tabs or not."""
	sections = [s for tab in stored for s in tab["sections"]] if "sections" in stored[0] else stored
	return [section["name"] for section in sections if "columns" in section]
