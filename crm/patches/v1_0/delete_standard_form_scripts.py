import frappe

# the Lead and Deal record files now do what these rows did
STANDARD_ROWS = (
	"Product Details Script for CRM Deal",
	"Product Details Script for CRM Lead",
	"Forecasting Script",
	"Create Quotation from CRM Deal",
)


def execute():
	"""Delete CRM's own rows; a copy a site made of one is not standard and stays."""
	frappe.db.delete("CRM Form Script", {"name": ("in", STANDARD_ROWS), "is_standard": 1})
