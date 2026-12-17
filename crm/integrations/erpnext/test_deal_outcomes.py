# Copyright (c) 2026, Frappe Technologies Pvt. Ltd. and contributors
# For license information, please see license.txt

from unittest import TestCase
from unittest.mock import MagicMock, patch

import frappe

from crm.integrations.erpnext import deal_outcomes as outcomes


class TestDealOutcomeEvents(TestCase):
	def setUp(self):
		self.settings = frappe._dict(enabled=1, close_deals_from_erpnext=1)
		self.enterContext(patch.object(frappe, "get_cached_doc", return_value=self.settings))
		self.schedule_outcome = outcomes.schedule_outcome
		self.schedule = self.enterContext(patch.object(outcomes, "schedule_outcome"))

	def test_marks_quotation_loss_once_per_document(self):
		quote = frappe._dict(
			doctype="Quotation",
			name="QUO-1",
			crm_deal="DEAL-1",
			docstatus=1,
			status="Lost",
			flags=frappe._dict(),
			has_value_changed=lambda field: field == "status",
		)
		outcomes.quotation_changed(quote)
		outcomes.quotation_changed(quote)
		self.schedule.assert_called_once_with("DEAL-1", "Quotation", "QUO-1", ["QUO-1"])

	def test_editing_previously_lost_quotation_does_not_close_deal(self):
		quote = frappe._dict(
			crm_deal="DEAL-1",
			docstatus=1,
			status="Lost",
			flags=frappe._dict(),
			has_value_changed=lambda field: False,
		)
		outcomes.quotation_changed(quote)
		self.schedule.assert_not_called()

	def test_order_groups_quotations_by_deal(self):
		order = frappe._dict(
			doctype="Sales Order",
			name="SO-1",
			items=[
				frappe._dict(prevdoc_docname="QUO-1"),
				frappe._dict(prevdoc_docname="QUO-2"),
				frappe._dict(prevdoc_docname="QUO-3"),
			],
		)
		linked = [
			frappe._dict(name="QUO-1", crm_deal="DEAL-1"),
			frappe._dict(name="QUO-2", crm_deal="DEAL-1"),
			frappe._dict(name="QUO-3", crm_deal="DEAL-2"),
		]
		with (
			patch.object(frappe, "db", new_callable=MagicMock) as db,
			patch.object(frappe, "get_list", return_value=linked),
			patch.object(outcomes, "enqueue_outcome") as enqueue,
		):
			outcomes.sales_order_submitted(order)
			enqueue.assert_not_called()
			db.after_commit.add.call_args.args[0]()
		enqueue.assert_any_call("DEAL-1", "Sales Order", "SO-1", ["QUO-1", "QUO-2"])
		enqueue.assert_any_call("DEAL-2", "Sales Order", "SO-1", ["QUO-3"])
		self.assertEqual(enqueue.call_count, 2)

	def test_remote_and_opted_out_settings_do_not_queue(self):
		order = frappe._dict(items=[frappe._dict(prevdoc_docname="QUO-1")])
		for field in ("close_deals_from_erpnext", "enabled", "is_erpnext_in_different_site"):
			with (
				self.subTest(field=field),
				patch.dict(self.settings, {field: not self.settings.get(field)}),
				patch.object(frappe, "db", new_callable=MagicMock) as db,
			):
				outcomes.sales_order_submitted(order)
				db.after_commit.add.assert_not_called()

	def test_dispatch_waits_for_commit(self):
		with (
			patch.object(frappe, "db", new_callable=MagicMock) as db,
			patch.object(frappe, "enqueue") as enqueue,
		):
			self.schedule_outcome("DEAL-1", "Quotation", "QUO-1", ["QUO-1"])
			enqueue.assert_not_called()
			db.after_commit.add.call_args.args[0]()
			enqueue.assert_called_once_with(
				outcomes.apply_outcome,
				deal="DEAL-1",
				source_type="Quotation",
				source_name="QUO-1",
				quotations=["QUO-1"],
			)


class TestApplyDealOutcome(TestCase):
	def setUp(self):
		self.settings = frappe._dict(
			enabled=1,
			close_deals_from_erpnext=1,
			won_deal_status="Contracted",
			lost_deal_status="Declined",
			default_deal_loss_reason="Other",
		)
		self.deal = MagicMock(status="Negotiating")
		self.source = frappe._dict(docstatus=1, check_permission=MagicMock())
		self.enterContext(patch.object(outcomes, "_", side_effect=lambda message: message))
		self.get_doc = self.enterContext(
			patch.object(frappe, "get_doc", side_effect=[self.deal, self.source])
		)
		self.enterContext(patch.object(frappe, "get_cached_doc", return_value=self.settings))
		self.stage_types = {"Negotiating": "Ongoing", "Contracted": "Won", "Declined": "Lost"}
		self.enterContext(patch.object(outcomes, "status_type", side_effect=self.stage_types.get))
		self.db = self.enterContext(patch.object(frappe, "db", new_callable=MagicMock))
		self.db.exists.return_value = False
		self.meta = self.enterContext(patch.object(frappe, "get_meta"))
		self.meta.return_value.has_field.return_value = False

	def apply(self, source_type):
		self.source.doctype = source_type
		self.get_doc.side_effect = [self.deal, self.source]
		outcomes.apply_outcome("DEAL-1", source_type, self.source.name, ["QUO-1"])

	def test_fully_ordered_quotation_moves_deal_to_configured_stage(self):
		self.source.name = "SO-1"
		self.db.exists.return_value = True
		self.apply("Sales Order")
		self.deal.check_permission.assert_called_once_with("write")
		self.get_doc.assert_any_call("CRM Deal", "DEAL-1", for_update=True)
		self.db.exists.assert_called_once_with(
			"Quotation",
			{
				"crm_deal": "DEAL-1",
				"name": ("in", ["QUO-1"]),
				"docstatus": 1,
				"status": "Ordered",
			},
		)
		self.assertEqual(self.deal.status, "Contracted")
		self.deal.save.assert_called_once()
		self.assertIn("SO-1", self.deal.add_comment.call_args.kwargs["text"])
		self.apply("Sales Order")
		self.deal.save.assert_called_once()

	def test_partial_order_keeps_deal_open(self):
		self.source.name = "SO-1"
		self.apply("Sales Order")
		self.deal.save.assert_not_called()

	def test_cancelled_order_cannot_close_deal(self):
		self.source.update(name="SO-1", docstatus=2)
		self.apply("Sales Order")
		self.deal.save.assert_not_called()
		self.db.exists.assert_not_called()

	def test_active_alternative_keeps_deal_open(self):
		self.source.update(name="QUO-1", crm_deal="DEAL-1", status="Lost")
		self.meta.return_value.has_field.return_value = True
		self.db.exists.side_effect = [False, True]
		self.apply("Quotation")
		self.deal.save.assert_not_called()
		self.assertEqual(
			self.db.exists.call_args.args[1],
			{
				"crm_deal": "DEAL-1",
				"docstatus": ("<", 2),
				"is_active": 1,
				"status": ("not in", ("Lost", "Expired", "Cancelled")),
			},
		)

	def test_last_quotation_loss_saves_reason_and_escapes_timeline_details(self):
		self.source.update(
			name="QUO-1",
			crm_deal="DEAL-1",
			status="Lost",
			order_lost_reason="<special terms>",
			lost_reasons=[frappe._dict(lost_reason="Price")],
		)
		self.apply("Quotation")
		self.assertEqual(self.deal.status, "Declined")
		self.assertEqual(self.deal.lost_reason, "Other")
		self.assertEqual(self.deal.lost_notes, "Price\n<special terms>")
		self.deal.save.assert_called_once()
		self.assertIn("QUO-1", self.deal.add_comment.call_args.kwargs["text"])
		self.assertIn("&lt;special terms&gt;", self.deal.add_comment.call_args.kwargs["text"])

	def test_existing_closed_stage_is_preserved(self):
		self.source.name = "SO-1"
		self.deal.status = "Declined"
		self.apply("Sales Order")
		self.deal.save.assert_not_called()
		self.db.exists.assert_not_called()

	def test_actor_without_deal_write_permission_cannot_close_deal(self):
		self.source.name = "SO-1"
		self.deal.check_permission.side_effect = frappe.PermissionError
		with self.assertRaises(frappe.PermissionError):
			self.apply("Sales Order")
		self.deal.save.assert_not_called()
		self.db.exists.assert_not_called()
