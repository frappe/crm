# Copyright (c) 2026, Frappe Technologies Pvt. Ltd. and contributors
# For license information, please see license.txt

from unittest import TestCase
from unittest.mock import MagicMock, patch

import frappe

from crm.fcrm.doctype.erpnext_crm_settings import erpnext_crm_settings
from crm.integrations.erpnext import deal_outcomes as outcomes


class TestDealOutcomeEvents(TestCase):
	def setUp(self):
		self.settings = frappe._dict(enabled=1, close_deals_from_erpnext=1)
		self.enterContext(patch.object(frappe, "get_cached_doc", return_value=self.settings))
		self.schedule_outcome = outcomes.schedule_outcome
		self.schedule = self.enterContext(patch.object(outcomes, "schedule_outcome"))

	def quotation(self, changed_field, **values):
		return frappe._dict(
			doctype="Quotation",
			name="QUO-1",
			crm_deal="DEAL-1",
			flags=frappe._dict(),
			has_value_changed=lambda field: field == changed_field,
			**values,
		)

	def test_marks_quotation_loss_once_per_document(self):
		quote = self.quotation("status", docstatus=1, status="Lost")
		outcomes.quotation_changed(quote)
		outcomes.quotation_changed(quote)
		self.schedule.assert_called_once_with("DEAL-1", "Quotation", "QUO-1", ["QUO-1"])

	def test_editing_previously_lost_quotation_does_not_close_deal(self):
		outcomes.quotation_changed(self.quotation(None, docstatus=1, status="Lost"))
		self.schedule.assert_not_called()

	def test_cancelling_quotation_queues_deal_check(self):
		outcomes.quotation_changed(self.quotation("docstatus", docstatus=2, status="Cancelled"))
		self.schedule.assert_called_once_with("DEAL-1", "Quotation", "QUO-1", ["QUO-1"])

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
			patch.object(outcomes, "enqueue_outcome") as enqueue,
		):
			db.get_values.return_value = linked
			outcomes.sales_order_submitted(order)
			enqueue.assert_not_called()
			db.after_commit.add.call_args.args[0]()
		self.assertEqual(
			db.get_values.call_args.args[1],
			{"name": ("in", ["QUO-1", "QUO-2", "QUO-3"]), "crm_deal": ("is", "set")},
		)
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

	def test_dispatch_failure_reaches_error_log(self):
		with (
			patch.object(frappe, "enqueue", side_effect=ConnectionError),
			patch.object(frappe, "log_error") as log_error,
		):
			outcomes.enqueue_outcome("DEAL-1", "Quotation", "QUO-1", ["QUO-1"])
		log_error.assert_called_once()
		self.assertTrue(log_error.call_args.kwargs["defer_insert"])


class TestApplyDealOutcome(TestCase):
	def setUp(self):
		self.settings = frappe._dict(
			enabled=1,
			close_deals_from_erpnext=1,
			won_deal_status="Contracted",
			lost_deal_status="Declined",
			default_deal_loss_reason="Other",
		)
		self.deal = MagicMock(status="Negotiating", flags=frappe._dict())
		self.order = frappe._dict(doctype="Sales Order", name="SO-1", docstatus=1)
		self.enterContext(patch.object(outcomes, "_", side_effect=lambda message: message))
		self.get_doc = self.enterContext(patch.object(frappe, "get_doc"))
		self.enterContext(patch.object(frappe, "get_cached_doc", return_value=self.settings))
		self.stage_types = {"Negotiating": "Ongoing", "Contracted": "Won", "Declined": "Lost"}
		self.enterContext(patch.object(outcomes, "status_type", side_effect=self.stage_types.get))
		self.db = self.enterContext(patch.object(frappe, "db", new_callable=MagicMock))
		self.db.exists.return_value = False
		self.db.get_value.return_value = None
		self.meta = self.enterContext(patch.object(frappe, "get_meta"))
		self.meta.return_value.has_field.return_value = False

	def apply(self, source_type, source_name, *docs):
		self.get_doc.side_effect = [self.deal, *docs]
		outcomes.apply_outcome("DEAL-1", source_type, source_name, ["QUO-1"])

	def test_fully_ordered_quotation_closes_deal_as_won_without_customer_hook(self):
		self.db.exists.return_value = True
		self.apply("Sales Order", "SO-1", self.order)
		self.get_doc.assert_any_call("CRM Deal", "DEAL-1", for_update=True)
		self.db.exists.assert_called_once_with(
			"Quotation",
			{"crm_deal": "DEAL-1", "name": ("in", ["QUO-1"]), "docstatus": 1, "status": "Ordered"},
		)
		self.assertEqual(self.deal.status, "Contracted")
		self.assertTrue(self.deal.flags.ignore_permissions)
		self.assertTrue(self.deal.flags.skip_erpnext_customer)
		self.deal.save.assert_called_once()
		self.assertEqual(self.deal.add_comment.call_args.args[0], "Info")
		self.assertIn("SO-1", self.deal.add_comment.call_args.kwargs["text"])
		self.apply("Sales Order", "SO-1")
		self.deal.save.assert_called_once()

	def test_partial_order_keeps_deal_open(self):
		self.apply("Sales Order", "SO-1", self.order)
		self.deal.save.assert_not_called()

	def test_cancelled_order_cannot_close_deal(self):
		self.order.docstatus = 2
		self.apply("Sales Order", "SO-1", self.order)
		self.deal.save.assert_not_called()
		self.db.exists.assert_not_called()

	def test_open_alternative_keeps_deal_open(self):
		self.meta.return_value.has_field.return_value = True
		self.db.exists.side_effect = [False, True]
		self.apply("Quotation", "QUO-1")
		self.deal.save.assert_not_called()
		self.db.get_value.assert_not_called()
		self.assertEqual(
			self.db.exists.call_args.args[1],
			{
				"crm_deal": "DEAL-1",
				"docstatus": 1,
				"is_active": 1,
				"status": ("not in", ("Lost", "Expired", "Cancelled")),
			},
		)

	def test_last_quotation_loss_saves_reason_and_escapes_timeline_details(self):
		lost = frappe._dict(
			doctype="Quotation",
			name="QUO-1",
			order_lost_reason="<special terms>",
			lost_reasons=[frappe._dict(lost_reason="Price")],
		)
		self.db.get_value.return_value = "QUO-1"
		self.apply("Quotation", "QUO-1", lost)
		self.assertEqual(
			self.db.get_value.call_args.args[1], {"crm_deal": "DEAL-1", "docstatus": 1, "status": "Lost"}
		)
		self.assertEqual(self.deal.status, "Declined")
		self.assertEqual(self.deal.lost_reason, "Other")
		self.assertEqual(self.deal.lost_notes, "Price\n<special terms>")
		self.deal.save.assert_called_once()
		text = self.deal.add_comment.call_args.kwargs["text"]
		self.assertIn("QUO-1", text)
		self.assertIn("Price<br>&lt;special terms&gt;", text)

	def test_cancel_without_lost_quotation_keeps_deal_open(self):
		self.apply("Quotation", "QUO-2")
		self.deal.save.assert_not_called()

	def test_existing_closed_stage_is_preserved(self):
		self.deal.status = "Declined"
		self.apply("Sales Order", "SO-1")
		self.deal.save.assert_not_called()
		self.db.exists.assert_not_called()


class TestCustomerCreationSkip(TestCase):
	def test_erpnext_closure_does_not_create_customer(self):
		settings = frappe._dict(enabled=1, create_customer_on_status_change=1, deal_status="Won")
		deal = frappe._dict(status="Won", flags=frappe._dict(skip_erpnext_customer=True))
		with (
			patch.object(frappe, "get_single", return_value=settings),
			patch.object(erpnext_crm_settings, "create_customer_from_deal") as create,
		):
			erpnext_crm_settings.create_customer_in_erpnext(deal, "on_update")
		create.assert_not_called()
