import dataclasses
import re
from urllib.parse import urlparse

import frappe
from bs4 import BeautifulSoup, Tag
from frappe import _

from crm.api.setup import form_matcher
from crm.api.setup.website import READ_SETTINGS
from crm.domain_enrichment.config import get_config
from crm.domain_enrichment.crawler import crawl_page

FIELDS_LIMIT = 40
OPTIONS_LIMIT = 20
TEXT_LIMIT = 140
SKIPPED_INPUTS = {"hidden", "submit", "button", "reset", "image", "file", "password", "search"}
FIELD_TAGS = ["input", "textarea", "select"]
HEADINGS = ["h1", "h2", "h3", "h4", "h5", "h6"]
TRAP = re.compile(r"honeypot|hp[-_]|[-_]hp\b|captcha|recaptcha|turnstile|^url2$|bot[-_]?field|trap", re.I)
CONSENT = re.compile(r"\b(agree|consent|privacy|terms|gdpr|subscribe|newsletter)\b", re.I)
HIDDEN_STYLE = re.compile(r"display\s*:\s*none|visibility\s*:\s*hidden", re.I)
HALF_WIDTH = re.compile(
	r"(^|[\s:])(col-(xs-|sm-|md-|lg-|xl-)?6|w-1/2|half|one-half|width-50|gfield--width-half|elementor-col-50)($|\s)",
	re.I,
)
# script-drawn forms: the page holds a loader, not the fields
FORM_TOOLS = {
	"HubSpot": ("js.hsforms.net", "hbspt.forms.create", "hsforms.com"),
	"Typeform": ("embed.typeform.com", "typeform.com/to/", "data-tf-widget"),
	"Google Forms": ("docs.google.com/forms", "forms.gle/"),
	"Jotform": ("jotform.com/jsform", "form.jotform.com", "jotfor.ms"),
	"Wix": ("wix.com website builder", "static.parastorage.com", "wixstatic.com"),
	"Squarespace": ("squarespace.com", "squarespace-cdn.com"),
	"a Frappe Web Form": ("frappe.web_form", "web-form-container"),
}


def read_form(url: str) -> dict:
	"""The page's contact form as a CRM form could copy it: sections, columns and fields. Writes nothing."""
	url = get_page_url(url)
	cfg = get_config()
	cfg = dataclasses.replace(cfg, settings={**cfg.settings, **READ_SETTINGS, "max_pages": 1})
	page, soup = crawl_page(url, cfg)
	# a refusal page, such as a bot check's 403, is not the site's form
	if soup is None or page.status_code >= 400:
		return get_failure(page.url, "unreachable")
	return read_page(soup, page.url, page.html)


def read_page(soup: BeautifulSoup, url: str, html: str = "") -> dict:
	form = pick_form(soup)
	if form is None:
		provider = get_form_tool(html or str(soup))
		if provider:
			return get_failure(url, "script_form", provider)
		return get_failure(url, "framed_form" if has_form_frame(soup) else "no_form")
	sections, fields = read_layout(form)
	form_matcher.match_lead_fields(fields)
	title = get_title(form)
	# the form's own heading is its title, not a section
	if sections and sections[0]["label"] == title:
		sections[0]["label"] = ""
	return {
		"url": url,
		"title": title,
		"sections": sections,
		"fields": [get_public_field(field) for field in fields[:FIELDS_LIMIT]],
		"more_fields": max(len(fields) - FIELDS_LIMIT, 0),
		"reason": "",
		"provider": "",
	}


def get_public_field(field: dict) -> dict:
	"""The field without the page's own attributes, which only the Lead match reads."""
	return {key: value for key, value in field.items() if key not in ("name", "autocomplete", "input_type")}


def get_page_url(url: str) -> str:
	url = (url or "").strip()
	if url and not urlparse(url).scheme:
		url = f"https://{url}"
	parsed = urlparse(url)
	if parsed.scheme not in ("http", "https") or "." not in parsed.netloc:
		frappe.throw(_("Enter the page address, such as example.com/contact"))
	return url


def get_failure(url: str, reason: str, provider: str = "") -> dict:
	return {
		"url": url,
		"title": "",
		"sections": [],
		"fields": [],
		"more_fields": 0,
		"reason": reason,
		"provider": provider,
	}


def get_form_tool(html: str) -> str:
	text = html.lower()
	return next((name for name, marks in FORM_TOOLS.items() if any(mark in text for mark in marks)), "")


def has_form_frame(soup: BeautifulSoup) -> bool:
	"""A frame whose address names a form, such as /contact-us-form/new: its fields are another page's."""
	return any("form" in (frame.get("src") or "").lower() for frame in soup.find_all("iframe"))


def pick_form(soup: BeautifulSoup) -> Tag | None:
	"""The form with the most fields to fill; login, search and one-field signup forms do not count."""
	forms = [form for form in soup.find_all("form") if is_contact_form(form)]
	return max(forms, key=lambda form: len(get_controls(form)), default=None)


def is_contact_form(form: Tag) -> bool:
	passwords = form.find_all("input", attrs={"type": re.compile("^password$", re.I)})
	if form.get("role") == "search" or any(not is_hidden(password) for password in passwords):
		return False
	return len(get_controls(form)) >= 2


def get_controls(form: Tag) -> list[Tag]:
	"""Fields a visitor fills, radio and checkbox groups once each, in page order."""
	controls, groups = [], set()
	for control in form.find_all(FIELD_TAGS):
		if not is_fillable(control):
			continue
		kind = get_input_type(control)
		if kind in ("radio", "checkbox") and control.get("name"):
			if control["name"] in groups:
				continue
			groups.add(control["name"])
		controls.append(control)
	return controls


def is_fillable(control: Tag) -> bool:
	if control.name == "input" and get_input_type(control) in SKIPPED_INPUTS:
		return False
	marks = " ".join([control.get("name", ""), control.get("id", ""), " ".join(control.get("class", []))])
	return not TRAP.search(marks) and not is_hidden(control)


def is_hidden(control: Tag) -> bool:
	"""Hidden from visitors: a bot trap or a field the page never shows."""
	if control.get("tabindex") == "-1" or control.get("aria-hidden") == "true":
		return True
	return any(
		HIDDEN_STYLE.search(node.get("style", "")) for node in [control, *control.parents] if node.name
	)


def get_input_type(control: Tag) -> str:
	if control.name != "input":
		return control.name
	return (control.get("type") or "text").strip().lower()


def read_layout(form: Tag) -> tuple[list[dict], list[dict]]:
	"""Sections from legends and headings; two columns where fields sit half width side by side."""
	controls = {id(control) for control in get_controls(form)}
	sections, fields, heading = [], [], ""
	for node in form.find_all(["legend", *HEADINGS, *FIELD_TAGS]):
		if node.name not in FIELD_TAGS:
			heading = clean_text(node.get_text(" ", strip=True))
			continue
		field = read_field(form, node) if id(node) in controls else None
		if field is None:
			continue
		section = get_section(sections, heading, 2 if is_half_width(node, form) else 1)
		field["section"] = len(sections) - 1
		field["column"] = 1 + section["count"] % section["columns"]
		section["count"] += 1
		fields.append(field)
	return get_public_sections(sections), fields


def get_section(sections: list[dict], heading: str, columns: int) -> dict:
	"""The section a field goes in: the last one, or a new one when the heading or the column count changes."""
	if sections and sections[-1]["heading"] == heading and sections[-1]["columns"] == columns:
		return sections[-1]
	# a section split only for its columns carries on under its title, untitled
	used = any(section["heading"] == heading for section in sections)
	sections.append({"heading": heading, "label": "" if used else heading, "columns": columns, "count": 0})
	return sections[-1]


def get_public_sections(sections: list[dict]) -> list[dict]:
	return [{"label": section["label"], "columns": section["columns"]} for section in sections]


def read_field(form: Tag, control: Tag) -> dict | None:
	kind = get_input_type(control)
	label = get_label(form, control)
	# a lone tick box is consent or a signup, not a lead's detail
	if not label or (kind == "checkbox" and not is_group(form, control) and CONSENT.search(label)):
		return None
	return {
		"label": label,
		"type": get_type(control, kind),
		"required": is_required(control, form),
		"options": get_options(form, control, kind),
		"name": control.get("name", ""),
		"autocomplete": (control.get("autocomplete") or "").lower(),
		"input_type": kind,
		"lead_field": "",
	}


def get_type(control: Tag, kind: str) -> str:
	if kind in ("select", "radio"):
		return "select"
	if kind == "checkbox":
		return "checkbox"
	if kind == "textarea":
		return "long"
	return {"email": "email", "tel": "phone", "number": "number", "date": "date"}.get(kind, "text")


def get_label(form: Tag, control: Tag) -> str:
	if is_group(form, control):
		return get_group_label(form, control)
	for text in get_label_texts(form, control):
		text = clean_text(text)
		if text:
			return text
	return ""


def is_group(form: Tag, control: Tag) -> bool:
	name = control.get("name")
	return bool(name) and get_input_type(control) in ("radio", "checkbox") and len(get_group(form, name)) > 1


def get_group(form: Tag, name: str) -> list[Tag]:
	return form.find_all("input", attrs={"name": name})


def get_group_label(form: Tag, control: Tag) -> str:
	"""A radio or checkbox group's legend, or its container's label, else its name."""
	fieldset = control.find_parent("fieldset")
	if fieldset and fieldset.legend:
		return clean_text(fieldset.legend.get_text(" ", strip=True))
	container = control.find_parent(attrs={"role": re.compile("^(radio)?group$")})
	label = container and (
		container.get("aria-label") or get_text_by_id(form, container.get("aria-labelledby"))
	)
	return clean_text(label or humanize(control["name"]))


def get_text_by_id(form: Tag, ids: str | None) -> str:
	node = form.find(id=ids.split()[0]) if ids else None
	return node.get_text(" ", strip=True) if node else ""


def get_own_label(form: Tag, control: Tag) -> str:
	"""The text of the control's own label element: label[for] or a wrapping label."""
	label = form.find("label", attrs={"for": control["id"]}) if control.get("id") else None
	label = label or control.find_parent("label")
	return label.get_text(" ", strip=True) if label else ""


def get_label_texts(form: Tag, control: Tag):
	yield get_own_label(form, control)
	yield control.get("aria-label", "")
	yield get_text_by_id(form, control.get("aria-labelledby"))
	yield control.get("placeholder", "")
	yield humanize(control.get("name", ""))


def clean_text(text: str) -> str:
	text = re.sub(r"\(\s*required\s*\)|\*", "", text or "", flags=re.I)
	return re.sub(r"\s+", " ", text).strip(" :").strip()[:TEXT_LIMIT]


def humanize(name: str) -> str:
	words = re.sub(r"[\[\]_\-.]+", " ", re.sub(r"([a-z])([A-Z])", r"\1 \2", name or "")).strip()
	if not words or re.fullmatch(r"(field|input|your)?\s*\d*", words, re.I):
		return ""
	return words[:1].upper() + words[1:].lower()


def is_required(control: Tag, form: Tag) -> bool:
	if control.has_attr("required") or control.get("aria-required") == "true":
		return True
	return "*" in get_own_label(form, control)


def get_options(form: Tag, control: Tag, kind: str) -> list[str]:
	if kind == "select":
		texts = [
			option.get_text(" ", strip=True) for option in control.find_all("option") if option.get("value")
		]
	elif is_group(form, control):
		texts = [
			get_own_label(form, entry) or entry.get("value", "") for entry in get_group(form, control["name"])
		]
	else:
		return []
	return [clean_text(text) for text in texts if clean_text(text)][:OPTIONS_LIMIT]


def is_half_width(control: Tag, form: Tag) -> bool:
	for node in [control, *control.parents]:
		if node is form or node.name is None:
			return False
		if HALF_WIDTH.search(" ".join(node.get("class", []))):
			return True
	return False


def get_title(form: Tag) -> str:
	heading = form.find_previous(["h1", "h2", "h3"]) or form.find(HEADINGS)
	return clean_text(heading.get_text(" ", strip=True)) if heading else ""
