# Copyright (c) 2023, Frappe Technologies Pvt. Ltd. and contributors
# For license information, please see license.txt

from datetime import timedelta

import frappe
from frappe import _
from frappe.model.document import Document
from frappe.utils import (
	add_to_date,
	get_datetime,
	get_weekdays,
	getdate,
	now_datetime,
	time_diff_in_seconds,
	to_timedelta,
)

from crm.fcrm.doctype.crm_service_level_agreement.utils import get_context

RESPONSE_FIELDS = (
	"first_responded_on",
	"first_response_time",
	"last_responded_on",
	"last_response_time",
	"sla_status",
)
SLA_FIELDS = (*RESPONSE_FIELDS, "communication_status", "response_by", "sla_creation")


class CRMServiceLevelAgreement(Document):
	# begin: auto-generated types
	# This code is auto-generated. Do not modify anything in this block.

	from typing import TYPE_CHECKING

	if TYPE_CHECKING:
		from frappe.types import DF

		from crm.fcrm.doctype.crm_service_day.crm_service_day import CRMServiceDay
		from crm.fcrm.doctype.crm_service_level_priority.crm_service_level_priority import (
			CRMServiceLevelPriority,
		)

		apply_on: DF.Link
		condition: DF.Code | None
		condition_json: DF.Code | None
		default: DF.Check
		enabled: DF.Check
		end_date: DF.Date | None
		holiday_list: DF.Link | None
		priorities: DF.Table[CRMServiceLevelPriority]
		rolling_responses: DF.Check
		sla_name: DF.Data
		start_date: DF.Date | None
		working_hours: DF.Table[CRMServiceDay]
	# end: auto-generated types

	def validate(self):
		self.validate_default()
		self.validate_condition()
		self.validate_working_hours()

	def validate_working_hours(self):
		for row in self.working_hours:
			if to_timedelta(row.end_time) <= to_timedelta(row.start_time):
				frappe.throw(_("End Time must be later than Start Time for {0}").format(row.workday))

	def validate_default(self):
		if self.default:
			other_slas = frappe.get_all(
				"CRM Service Level Agreement",
				filters={"apply_on": self.apply_on, "default": True, "name": ["!=", self.name]},
				fields=["name"],
			)
			if other_slas:
				frappe.throw(
					_("Default Service Level Agreement already exists for {0}").format(self.apply_on)
				)

	def validate_condition(self):
		if not self.condition:
			return
		try:
			temp_doc = frappe.new_doc(self.apply_on)
			frappe.safe_eval(self.condition, None, get_context(temp_doc))
		except Exception as e:
			frappe.throw(_("The Condition '{0}' is invalid: {1}").format(self.condition, str(e)))

	def apply(self, doc: Document):
		self.handle_creation(doc)
		self.handle_communication_status(doc)
		self.handle_targets(doc)
		self.handle_sla_status(doc)
		self.handle_rolling_sla_status(doc)

	def record_response(self, doc: Document, at) -> bool:
		at = get_datetime(at)
		previous = doc.first_responded_on and get_datetime(doc.first_responded_on)
		if previous and previous <= at:
			return False

		if not doc.last_responded_on or get_datetime(doc.last_responded_on) == previous:
			doc.last_responded_on = at
			doc.last_response_time = None
		doc.first_responded_on = at
		doc.first_response_time = None
		self.set_first_response_time(doc)
		self.handle_sla_status(doc)
		self.handle_rolling_sla_status(doc)

		frappe.db.set_value(
			doc.doctype,
			doc.name,
			{field: doc.get(field) for field in RESPONSE_FIELDS},
			update_modified=False,
		)
		return True

	def apply_communication_status(self, doc: Document, status: str):
		"""Apply the SLA to a communication status set without saving `doc`, such as by an email."""
		doc.load_doc_before_save()
		doc.communication_status = status
		self.apply(doc)
		frappe.db.set_value(
			doc.doctype,
			doc.name,
			{field: doc.get(field) for field in SLA_FIELDS},
			update_modified=False,
		)
		doc.update_child_table("rolling_responses")

	def handle_creation(self, doc: Document):
		doc.sla_creation = doc.sla_creation or now_datetime()

	def handle_communication_status(self, doc: Document):
		if doc.is_new() or not doc.has_value_changed("communication_status"):
			return
		self.set_first_responded_on(doc)
		self.set_first_response_time(doc)
		if self.rolling_responses:
			self.set_rolling_responses(doc)

	def set_first_responded_on(self, doc: Document):
		if doc.communication_status != self.get_default_priority():
			doc.first_responded_on = doc.first_responded_on or now_datetime()
			doc.last_responded_on = doc.last_responded_on or doc.first_responded_on

	def set_first_response_time(self, doc: Document):
		start_at = doc.sla_creation
		end_at = doc.first_responded_on
		if not start_at or not end_at:
			return
		if doc.first_response_time is None:
			doc.first_response_time = self.calc_elapsed_time(start_at, end_at)

		if doc.last_response_time is None and doc.first_response_time is not None:
			doc.last_response_time = doc.first_response_time

	def set_rolling_responses(self, doc: Document):
		if doc.last_response_time is None or not doc.last_responded_on:
			return
		if len(doc.rolling_responses) == 0:
			doc.append(
				"rolling_responses",
				{
					"response_time": doc.last_response_time,
					"responded_on": doc.last_responded_on,
					"status": "Failed" if self.is_first_response_failed(doc) else "Fulfilled",
				},
			)
		elif doc.communication_status != self.get_default_priority():
			current_time = now_datetime()
			doc.last_response_time = self.calc_elapsed_time(doc.last_responded_on, current_time)
			doc.last_responded_on = current_time
			is_failed = self.is_rolling_response_failed(doc)
			doc.append(
				"rolling_responses",
				{
					"response_time": doc.last_response_time,
					"responded_on": doc.last_responded_on,
					"status": "Failed" if is_failed else "Fulfilled",
				},
			)

	def handle_targets(self, doc: Document):
		self.set_response_by(doc)
		if self.rolling_responses and len(doc.rolling_responses) > 0:
			self.set_rolling_response_by(doc)

	def set_response_by(self, doc: Document):
		start_time = doc.sla_creation
		communication_status = doc.communication_status

		priorities = self.get_priorities()
		priority = priorities.get(communication_status)
		if not priority or doc.response_by:
			return

		first_response_time = priority.get("first_response_time", 0)
		end_time = self.calc_time(start_time, first_response_time)
		if end_time:
			doc.response_by = end_time

	def _update_rolling_response_by(self, doc: Document):
		default_priority = self.get_default_priority()
		if doc.communication_status != default_priority:
			return

		priorities = self.get_priorities()
		priority = priorities.get(default_priority)
		if not priority:
			return

		rolling_response_time = priority.get("first_response_time", 0)
		end_time = self.calc_time(now_datetime(), rolling_response_time)
		if end_time:
			doc.response_by = end_time

	def set_rolling_response_by(self, doc: Document):
		if not doc.response_by or not doc.last_responded_on:
			return
		self._update_rolling_response_by(doc)

	def handle_sla_status(self, doc: Document):
		is_failed = self.is_first_response_failed(doc)
		options = {
			"Fulfilled": True,
			"First Response Due": not doc.first_responded_on,
			"Failed": is_failed,
		}
		for status in options:
			if options[status]:
				doc.sla_status = status

	def is_first_response_failed(self, doc: Document):
		if not doc.first_responded_on:
			return get_datetime(doc.response_by) < now_datetime()
		return get_datetime(doc.response_by) < get_datetime(doc.first_responded_on)

	def handle_rolling_sla_status(self, doc: Document):
		if not self.rolling_responses or len(doc.rolling_responses) == 0:
			return

		is_failed = self.is_rolling_response_failed(doc)
		options = {
			"Fulfilled": True,
			"Rolling Response Due": doc.communication_status == self.get_default_priority(),
			"Failed": is_failed,
		}
		for status in options:
			if options[status]:
				doc.sla_status = status

	def is_rolling_response_failed(self, doc: Document):
		if not doc.response_by:
			return False
		# When waiting for agent's response (default priority), check if deadline has passed
		if doc.communication_status == self.get_default_priority():
			return get_datetime(doc.response_by) < now_datetime()
		# When agent has responded, check if they responded before the deadline
		if not doc.last_responded_on:
			return get_datetime(doc.response_by) < now_datetime()
		return get_datetime(doc.response_by) < get_datetime(doc.last_responded_on)

	def _time_to_seconds(self, time_obj):
		"""
		Convert time or timedelta object to seconds
		"""
		if isinstance(time_obj, timedelta):
			return time_obj.total_seconds()
		else:
			# datetime.time object
			return time_obj.hour * 3600 + time_obj.minute * 60 + time_obj.second

	def calc_time(
		self,
		start_at: str,
		duration_seconds: int,
	):
		res = get_datetime(start_at)
		time_needed = duration_seconds
		holidays = self.get_holidays()
		weekdays = get_weekdays()
		workdays = self.get_workdays()
		# Without working time on any day the loop below never ends, so there is no deadline.
		# A zero duration needs no working time: the deadline is the start itself.
		if time_needed and not any(
			to_timedelta(row.end_time) > to_timedelta(row.start_time) for row in workdays.values()
		):
			return None
		while time_needed:
			today = res
			today_day = getdate(today)
			today_weekday = weekdays[today.weekday()]
			is_workday = today_weekday in workdays
			is_holiday = today_day in holidays
			if is_holiday or not is_workday:
				res = add_to_date(res, days=1, as_datetime=True)
				continue
			today_workday = workdays[today_weekday]
			now_in_seconds = time_diff_in_seconds(today, today_day)

			# Convert time objects to seconds
			start_time_seconds = self._time_to_seconds(today_workday.start_time)
			end_time_seconds = self._time_to_seconds(today_workday.end_time)

			start_time = max(start_time_seconds, now_in_seconds)
			till_start_time = max(start_time - now_in_seconds, 0)
			end_time = max(end_time_seconds, now_in_seconds)
			time_left = max(end_time - start_time, 0)
			if not time_left:
				res = getdate(add_to_date(res, days=1, as_datetime=True))
				continue
			time_taken = min(time_needed, time_left)
			time_needed -= time_taken
			time_required = till_start_time + time_taken
			res = add_to_date(res, seconds=time_required, as_datetime=True)
		return res

	def calc_elapsed_time(self, start_time, end_time) -> float:
		"""
		Get took from start to end, excluding non-working hours

		:param start_at: Date at which calculation starts
		:param end_at: Date at which calculation ends
		:return: Number of seconds
		"""
		start_time = get_datetime(start_time)
		end_time = get_datetime(end_time)
		holiday_list = self.get_holidays()
		working_day_list = self.get_working_days()
		working_hours = self.get_working_hours()

		total_seconds = 0
		current_time = start_time

		while current_time < end_time:
			in_holiday_list = current_time.date() in holiday_list
			not_in_working_day_list = get_weekdays()[current_time.weekday()] not in working_day_list
			if (
				in_holiday_list
				or not_in_working_day_list
				or not self.is_working_time(current_time, working_hours)
			):
				current_time += timedelta(seconds=1)
				continue
			total_seconds += 1
			current_time += timedelta(seconds=1)

		return total_seconds

	def get_priorities(self):
		"""
		Return priorities related info as a dict. With `priority` as key
		"""
		res = {}
		for row in self.priorities:
			res[row.priority] = row
		return res

	def get_default_priority(self):
		"""
		Return default priority
		"""
		for row in self.priorities:
			if row.default_priority:
				return row.priority

		return self.priorities[0].priority

	def get_workdays(self) -> dict[str, dict]:
		"""
		Return workdays related info as a dict. With `workday` as key
		"""
		res = {}
		for row in self.working_hours:
			res[row.workday] = row
		return res

	def get_working_days(self) -> dict[str, dict]:
		workdays = []
		for row in self.working_hours:
			workdays.append(row.workday)
		return workdays

	def get_working_hours(self) -> dict[str, dict]:
		res = {}
		for row in self.working_hours:
			res[row.workday] = (row.start_time, row.end_time)
		return res

	def is_working_time(self, date_time, working_hours):
		day_of_week = get_weekdays()[date_time.weekday()]
		start_time, end_time = working_hours.get(day_of_week, (0, 0))

		if start_time == 0 and end_time == 0:
			return False

		date_time_seconds = timedelta(
			hours=date_time.hour, minutes=date_time.minute, seconds=date_time.second
		).total_seconds()

		# Convert time objects to seconds
		start_time_seconds = self._time_to_seconds(start_time)
		end_time_seconds = self._time_to_seconds(end_time)

		return start_time_seconds <= date_time_seconds < end_time_seconds

	def get_holidays(self):
		res = []
		if not self.holiday_list:
			return res
		holiday_list = frappe.get_doc("CRM Holiday List", self.holiday_list)
		for row in holiday_list.holidays:
			res.append(row.date)
		return res
