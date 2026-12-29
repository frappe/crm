import importlib.util
from pathlib import Path
from unittest.mock import patch

from frappe.tests import UnitTestCase

SCRIPT = Path(__file__).parents[2] / "scripts" / "publish_changelog.py"
spec = importlib.util.spec_from_file_location("publish_changelog", SCRIPT)
changelog = importlib.util.module_from_spec(spec)
spec.loader.exec_module(changelog)

LINK = "by @someone in https://github.com/frappe/crm/pull/1"
NOTES = f"""## What's Changed
* feat(whatsapp): chat from a lead (backport #12) {LINK}
* fix: open <b> safely {LINK}
* fix: open <b> safely (backport #13) {LINK}
* fix(deps): bump a package {LINK}
* chore: Release v16 {LINK}


**Full Changelog**: https://github.com/frappe/crm/compare/v16.9.0...v16.10.0"""


class TestPublishChangelog(UnitTestCase):
	def setUp(self):
		self.section = {"title": "What’s New", "is_group": 1, "doc_key": "new", "children": []}
		self.pending = []
		self.calls = []
		self.enterContext(patch.object(changelog, "newest_major", return_value=16))
		self.enterContext(patch.object(changelog, "release_notes", return_value=NOTES))
		self.enterContext(patch.object(changelog, "wiki", side_effect=self.fake_wiki))

	def fake_wiki(self, method, **params):
		name = method.rsplit(".", 1)[1]
		self.calls.append((name, params))
		return {
			"get_wiki_tree": {"children": [self.section]},
			"list_open_change_requests": self.pending,
			"create_change_request": {"name": "CR-1"},
			"create_cr_page": "page",
		}.get(name)

	def writes(self):
		reads = ("get_wiki_tree", "list_open_change_requests")
		return [call for call in self.calls if call[0] not in reads]

	def test_page_lists_what_users_notice(self):
		page = changelog.render("v16.10.0", changelog.parse_notes(NOTES))
		self.assertTrue(page.startswith("1 new feature and 1 improvement.\n"))
		self.assertIn("## New\n\n- Chat from a lead\n\n## Fixed\n\n- Open &lt;b> safely\n\n", page)
		self.assertNotIn("bump", page)

	def test_newest_release_goes_on_top_and_waits_for_review(self):
		self.section["children"] = [{"doc_key": "old", "route": "crm/whats-new/v16-9"}]
		changelog.main("v16.10.0", dry_run=False)
		names = [name for name, _ in self.writes()]
		self.assertEqual(
			names,
			["create_change_request", "create_cr_page", "reorder_cr_children", "submit_change_request"],
		)
		self.assertEqual(self.writes()[1][1]["slug"], "v16-10")
		self.assertEqual(self.writes()[2][1]["ordered_doc_keys"], ["page", "old"])

	def test_only_feature_releases_of_the_newest_line(self):
		for tag in ("v16.10.1", "v15.1.0"):
			changelog.main(tag, dry_run=False)
		changelog.main("v16.10.0", dry_run=True)
		self.assertEqual(self.calls, [])

	def test_running_twice_adds_nothing(self):
		self.pending = [{"name": "CR-0", "title": "Changelog for CRM 16.10", "status": "In Review"}]
		changelog.main("v16.10.0", dry_run=False)
		self.pending = []
		self.section["children"] = [{"doc_key": "ten", "route": "crm/whats-new/v16-10"}]
		changelog.main("v16.10.0", dry_run=False)
		self.assertEqual(self.writes(), [])

	def test_a_draft_left_by_a_failed_run_is_replaced(self):
		self.pending = [{"name": "CR-0", "title": "Changelog for CRM 16.10", "status": "Draft"}]
		changelog.main("v16.10.0", dry_run=False)
		self.assertEqual(self.writes()[0], ("archive_change_request", {"name": "CR-0"}))
		self.assertEqual(self.writes()[-1][0], "submit_change_request")

	def test_missing_section_stops_the_job(self):
		self.section["title"] = "Integrations"
		with self.assertRaises(SystemExit):
			changelog.main("v16.10.0", dry_run=False)
		self.assertEqual(self.writes(), [])
