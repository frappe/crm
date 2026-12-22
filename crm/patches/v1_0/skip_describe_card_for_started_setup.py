from crm.api.setup.progress import SetupProgress


def execute():
	"""The describe card is for a fresh run: a setup already started or complete goes on step by step."""
	progress = SetupProgress()
	if "describe" in progress.steps or not (progress.steps or progress.completed):
		return
	progress.set_step("describe", "skipped")
