import json
import os
import re
import shutil
import tempfile
from unittest.mock import patch

import frappe
from frappe.tests import IntegrationTestCase

from crm.api.record.fields_layout import get_fields_layout
from crm.form_layout import app_layout
from crm.form_layout.app_layout import get_app_layout, get_path, write_app_layout
from crm.form_layout.site_layout import (
	PARTS,
	STORED_TYPES,
	delete_shipped_site_layouts,
	get_layout,
	get_site_layout,
	set_site_layout,
)
from crm.form_layout.store import FormLayoutStore
from crm.patches.v1_0.add_lost_reason_section_to_site_side_panels import (
	execute as add_lost_reason_section_to_site_side_panels,
)
from crm.patches.v1_0.drop_layouts_equal_to_app_files import execute as drop_layouts_equal_to_app_files

SECTION = [{"name": "app_section", "columns": [{"name": "app_column", "fields": ["status"]}]}]
OTHER = [{"name": "other_section", "columns": [{"name": "other_column", "fields": ["website"]}]}]


class TestAppLayoutFiles(IntegrationTestCase):
	"""layouts.json of apps in a temporary bench: `crm` and `other`, in that layer order."""

	def setUp(self):
		self.root = tempfile.mkdtemp()
		self.addCleanup(shutil.rmtree, self.root)
		for patcher in (
			patch.object(app_layout, "get_path", self.get_path),
			patch.object(app_layout.PageApps, "get_layer_apps", lambda _apps, _doctype: ["crm", "other"]),
		):
			patcher.start()
			self.addCleanup(patcher.stop)

	def get_path(self, app: str, *parts: str) -> str:
		return os.path.join(self.root, app, app, "crm_pages", *parts)

	def ship(self, app: str, parts: dict):
		path = app_layout.get_layouts_path(app, "CRM Deal")
		os.makedirs(os.path.dirname(path), exist_ok=True)
		with open(path, "w") as file:
			json.dump(parts, file)
		return path

	def test_the_last_layer_with_the_part_wins(self):
		self.ship("crm", {"Details": SECTION, "Side Panel": SECTION})
		self.ship("other", {"Details": OTHER})

		self.assertEqual(get_app_layout("CRM Deal", "Details"), OTHER)
		self.assertEqual(get_app_layout("CRM Deal", "Side Panel"), SECTION)
		self.assertIsNone(get_app_layout("CRM Deal", "Quick Entry"))

	def test_callers_get_their_own_copy(self):
		self.ship("crm", {"Details": SECTION})
		get_app_layout("CRM Deal", "Details")[0]["name"] = "changed"
		self.assertEqual(get_app_layout("CRM Deal", "Details"), SECTION)

	def test_an_edited_file_is_read_again(self):
		path = self.ship("crm", {"Details": SECTION})
		self.assertEqual(get_app_layout("CRM Deal", "Details"), SECTION)

		self.ship("crm", {"Details": OTHER + SECTION})
		os.utime(path, ns=(1, 1))

		self.assertEqual(get_app_layout("CRM Deal", "Details"), OTHER + SECTION)

	def test_bad_json_names_the_file(self):
		path = app_layout.get_layouts_path("crm", "CRM Deal")
		os.makedirs(os.path.dirname(path))
		with open(path, "w") as file:
			file.write("{")
		with self.assertRaisesRegex(ValueError, re.escape(path)):
			get_app_layout("CRM Deal", "Details")

	def test_writer_needs_developer_mode(self):
		with patch.dict(frappe.conf, {"developer_mode": 0}):
			with self.assertRaises(frappe.PermissionError):
				write_app_layout("CRM Deal", "Details", SECTION)
		self.assertFalse(os.path.exists(app_layout.get_layouts_path("crm", "CRM Deal")))

	def test_writer_writes_the_app_that_ships_the_part_and_keeps_other_parts(self):
		self.ship("crm", {"Side Panel": SECTION})
		self.ship("other", {"Details": SECTION})

		with patch.dict(frappe.conf, {"developer_mode": 1}):
			written = write_app_layout("CRM Deal", "Details", OTHER)

		self.assertEqual(written, "other/crm_pages/doctypes/crm_deal/layouts.json")
		with open(os.path.join(self.root, "other", written)) as file:
			self.assertEqual(json.load(file), {"Details": OTHER})
		self.assertEqual(get_app_layout("CRM Deal", "Details"), OTHER)

	def test_writer_falls_back_to_the_doctypes_own_app(self):
		self.ship("other", {"Side Panel": SECTION})

		with patch.dict(frappe.conf, {"developer_mode": 1}):
			written = write_app_layout("CRM Deal", "Quick Entry", OTHER)

		self.assertEqual(written, "crm/crm_pages/doctypes/crm_deal/layouts.json")
		with open(os.path.join(self.root, "crm", written)) as file:
			text = file.read()
		self.assertEqual(text, frappe.as_json({"Quick Entry": OTHER}) + "\n")

	def test_writer_refuses_an_unknown_part(self):
		with patch.dict(frappe.conf, {"developer_mode": 1}):
			with self.assertRaises(frappe.ValidationError):
				write_app_layout("CRM Deal", "Header", SECTION)


class TestSiteLayouts(IntegrationTestCase):
	"""CRM's own layouts.json, and the CRM Fields Layout rows that override them."""

	def tearDown(self):
		frappe.db.rollback()

	def insert_row(self, doctype: str, part: str, layout: list):
		frappe.db.delete("CRM Fields Layout", {"dt": doctype, "type": STORED_TYPES[part]})
		doc = frappe.new_doc("CRM Fields Layout")
		doc.update({"dt": doctype, "type": STORED_TYPES[part], "layout": json.dumps(layout)})
		doc.insert(ignore_permissions=True)

	def test_every_shipped_layout_draws_without_a_site_row(self):
		frappe.db.delete("CRM Fields Layout")
		for doctype, part in shipped_parts():
			with self.subTest(doctype=doctype, part=part):
				self.assertEqual(get_layout(doctype, part), get_app_layout(doctype, part))
				tabs = get_fields_layout(doctype, STORED_TYPES[part])
				fields = [
					field
					for tab in tabs
					for section in tab["sections"]
					for column in section.get("columns") or []
					for field in column["fields"]
				]
				self.assertTrue(fields)

	def test_the_site_row_wins_over_the_app_file(self):
		self.insert_row("CRM Deal", "Quick Entry", SECTION)
		self.assertEqual(get_layout("CRM Deal", "Quick Entry"), SECTION)

	def test_a_layout_equal_to_the_app_file_keeps_no_row(self):
		set_site_layout("CRM Deal", "Quick Entry", SECTION)
		self.assertEqual(get_site_layout("CRM Deal", "Quick Entry"), SECTION)

		set_site_layout("CRM Deal", "Quick Entry", get_app_layout("CRM Deal", "Quick Entry"))

		self.assertIsNone(get_site_layout("CRM Deal", "Quick Entry"))

	def test_reset_deletes_the_site_row(self):
		self.insert_row("CRM Lead", "Side Panel", SECTION)

		FormLayoutStore("CRM Lead", "Side Panel").reset()

		self.assertIsNone(get_site_layout("CRM Lead", "Side Panel"))
		self.assertTrue(FormLayoutStore("CRM Lead", "Side Panel").get_layout()["is_default"])

	def test_patch_drops_only_rows_equal_to_the_app_file(self):
		self.insert_row("CRM Deal", "Quick Entry", get_app_layout("CRM Deal", "Quick Entry"))
		self.insert_row("CRM Lead", "Quick Entry", SECTION)
		self.insert_row("CRM Task", "Side Panel", SECTION)

		drop_layouts_equal_to_app_files()

		self.assertIsNone(get_site_layout("CRM Deal", "Quick Entry"))
		self.assertEqual(get_site_layout("CRM Lead", "Quick Entry"), SECTION)
		self.assertEqual(get_site_layout("CRM Task", "Side Panel"), SECTION)

	def test_patch_gives_saved_side_panels_the_lost_reason_section(self):
		_deal_lost, (contacts, *deal_rest) = split_lost_reason_section("CRM Deal")
		lead_lost, _lead_rest = split_lost_reason_section("CRM Lead")
		# saved while no record was Lost: the section comes back where the save hook put it
		self.insert_row("CRM Deal", "Side Panel", [contacts, *deal_rest])
		self.insert_row("CRM Lead", "Side Panel", SECTION)

		add_lost_reason_section_to_site_side_panels()

		# the Deal row then equals the app file, so the file draws
		self.assertIsNone(get_site_layout("CRM Deal", "Side Panel"))
		self.assertEqual(get_site_layout("CRM Lead", "Side Panel"), [lead_lost, *SECTION])

	def test_patch_keeps_a_site_row_that_has_the_section_where_it_is(self):
		deal_lost, (contacts, *_rest) = split_lost_reason_section("CRM Deal")
		layout = [contacts, *SECTION, deal_lost]
		self.insert_row("CRM Deal", "Side Panel", layout)

		add_lost_reason_section_to_site_side_panels()

		self.assertEqual(get_site_layout("CRM Deal", "Side Panel"), layout)

	def test_a_lost_deal_saves_no_layout_row(self):
		frappe.db.delete("CRM Fields Layout")
		deal = frappe.get_doc({"doctype": "CRM Deal"})
		deal.flags.ignore_mandatory = True
		deal.insert(ignore_permissions=True)

		deal.status = frappe.db.get_value("CRM Deal Status", {"type": "Lost"})
		deal.lost_reason = get_lost_reason()
		deal.save(ignore_permissions=True)

		self.assertFalse(frappe.get_all("CRM Fields Layout"))

	def test_restoring_defaults_drops_rows_of_shipped_parts_only(self):
		self.insert_row("CRM Deal", "Quick Entry", SECTION)
		self.insert_row("CRM Task", "Side Panel", SECTION)

		delete_shipped_site_layouts()

		self.assertIsNone(get_site_layout("CRM Deal", "Quick Entry"))
		# CRM ships no Task Side Panel: the site's own stays
		self.assertEqual(get_site_layout("CRM Task", "Side Panel"), SECTION)


def shipped_parts() -> list[tuple[str, str]]:
	"""(doctype, part) of every layout CRM's own layouts.json files ship."""
	doctypes = get_path("crm", "doctypes")
	parts = []
	for folder in sorted(os.listdir(doctypes)):
		path = os.path.join(doctypes, folder, "layouts.json")
		if os.path.exists(path):
			doctype = frappe.db.get_value("DocType", {"name": ("like", folder.replace("_", " "))})
			with open(path) as file:
				parts += [(doctype, part) for part in json.load(file) if part in PARTS.values()]
	return parts


def split_lost_reason_section(doctype: str) -> tuple[dict, list]:
	"""The app file's Side Panel as (its Lost Reason section, the other sections)."""
	sections = get_app_layout(doctype, "Side Panel")
	lost = next(section for section in sections if section["name"] == "lost_reason_section")
	return lost, [section for section in sections if section is not lost]


def get_lost_reason() -> str:
	"""A CRM Lost Reason that needs no notes."""
	if name := frappe.db.get_value("CRM Lost Reason", {"name": ("!=", "Other")}):
		return name
	return frappe.get_doc({"doctype": "CRM Lost Reason", "lost_reason": "Price"}).insert().name
