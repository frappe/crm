import re

from crm.api.settings import web_forms

DOCTYPE = "CRM Lead"
# autocomplete tokens and input types that name a Lead field outright
AUTOCOMPLETE = {
	"given-name": "first_name",
	"family-name": "last_name",
	"name": "first_name",
	"email": "email",
	"tel": "phone",
	"tel-national": "phone",
	"organization": "organization",
	"organization-title": "job_title",
	"url": "website",
}
INPUT_TYPES = {"email": "email", "tel": "phone", "url": "website"}
# a field's name attribute or label, as lowercase words joined by _
SYNONYMS = {
	"first_name": (
		"first_name",
		"firstname",
		"fname",
		"given_name",
		"name",
		"full_name",
		"fullname",
		"your_name",
	),
	"last_name": ("last_name", "lastname", "lname", "surname", "family_name"),
	"email": ("email", "e_mail", "email_address", "your_email", "work_email", "business_email", "mail"),
	"phone": ("phone", "telephone", "tel", "phone_number", "contact_number", "your_phone"),
	"mobile_no": ("mobile", "mobile_no", "mobile_number", "cell", "cell_phone", "whatsapp"),
	"organization": ("company", "company_name", "organization", "organisation", "business", "business_name"),
	"job_title": ("job_title", "jobtitle", "position", "designation", "role"),
	"website": ("website", "url", "site", "company_website", "web_site"),
	"no_of_employees": ("employees", "no_of_employees", "company_size", "team_size", "number_of_employees"),
	"industry": ("industry", "sector"),
}
BY_WORDS = {words: fieldname for fieldname, names in SYNONYMS.items() for words in names}


def match_lead_fields(fields: list[dict]) -> None:
	"""Set each field's `lead_field`: autocomplete, input type, name, then label; one field per Lead field."""
	catalog = {field["fieldname"]: field for field in web_forms.get_mappable_fields(DOCTYPE)}
	by_label = {to_words(field.get("label")): fieldname for fieldname, field in catalog.items()}
	taken = set()
	for field in fields:
		for fieldname in get_candidates(field, by_label):
			if fieldname in catalog and fieldname not in taken:
				field["lead_field"] = fieldname
				taken.add(fieldname)
				break


def get_candidates(field: dict, by_label: dict) -> list[str]:
	tokens = field["autocomplete"].split()
	name, label = to_words(field["name"]), to_words(field["label"])
	return [
		*(AUTOCOMPLETE.get(token, "") for token in tokens),
		INPUT_TYPES.get(field["input_type"], ""),
		BY_WORDS.get(name, ""),
		BY_WORDS.get(label, ""),
		by_label.get(label, ""),
	]


def to_words(text: str | None) -> str:
	"""Your E-mail Address → your_e_mail_address; form[first-name] → form_first_name."""
	return "_".join(re.findall(r"[a-z0-9]+", (text or "").lower()))
