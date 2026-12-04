from crm.integrations.sla_backfill import credit_past_call_responses


def execute():
	checked, credited, fulfilled = credit_past_call_responses()
	print(
		f"Failed SLAs checked: {checked}, credited from past calls: {credited}, turned Fulfilled: {fulfilled}"
	)
