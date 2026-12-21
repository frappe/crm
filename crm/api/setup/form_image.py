import asyncio
import io
import json
import re

import frappe
from frappe import _

from crm.api.setup import form_matcher
from crm.api.setup.entry import SETUP_AGENT, is_setup_agent_ready
from crm.api.setup.form_reader import (
	CONSENT,
	FIELDS_LIMIT,
	OPTIONS_LIMIT,
	clean_text,
	get_failure,
	get_public_field,
	get_public_sections,
	get_section,
)

IMAGE_TYPES = {".png": "image/png", ".jpg": "image/jpeg", ".jpeg": "image/jpeg", ".webp": "image/webp"}
IMAGE_MAX_BYTES = 5_000_000
# the longest side the model sees: a form stays readable, and the request stays small
IMAGE_MAX_SIDE = 2000
# a small file can still decode to a huge bitmap: refuse it before decoding
IMAGE_MAX_PIXELS = 40_000_000
SECTIONS_LIMIT = 10
MODEL_TIMEOUT = 90
MAX_OUTPUT_TOKENS = 6000
TYPES = {"text", "long", "email", "phone", "number", "date", "select", "checkbox"}
INPUT_TYPES = {"email": "email", "phone": "tel", "number": "number", "date": "date"}
PROMPT = """You read a screenshot of a contact form on a website and describe the form as JSON.
Reply with one JSON object and nothing else, in this shape:
{"is_form": true, "title": "", "sections": [{"label": ""}],
 "fields": [{"label": "", "type": "text", "required": false, "options": [], "section": 0, "half": false, "column": 1}]}
- fields: in reading order, top to bottom; in a row of two, left (column 1) then right (column 2).
- label: the field's visible label, word for word; its placeholder when it has no label.
- type: text, long (a box of several lines), email, phone, number, date, select (a dropdown, or a
  group of radio buttons or tick boxes, with its visible choices in options) or checkbox (one tick
  box).
- required: true when the field is marked with * or "required".
- half: true when the field is half the form's width (in a row of two, or alone in one half of
  a two-column grid); false when it spans the form's full width. column: 2 when a half-width
  field sits on the right, else 1.
- sections: a new section starts at a heading inside the form. A form with no headings is one
  section. section is the field's section index.
- title: the form's own heading, if one shows.
- Leave out buttons, captchas and consent or newsletter tick boxes.
If the image does not show a form, reply {"is_form": false}."""


def read_form_image(file_url: str) -> dict:
	"""A form's fields, sections and columns read from a screenshot by the setup agent's model.

	The caller's private, unattached upload of that image is deleted once read.
	"""
	file = get_image_file(file_url)
	try:
		image, mime_type = get_image(file)
	finally:
		file.delete(ignore_permissions=True)
	if not image:
		return get_failure("", "unreadable")
	if not is_setup_agent_ready():
		return get_failure("", "no_model")
	try:
		answer = ask_model(image, mime_type)
	except Exception:
		frappe.log_error(title="Form screenshot not read")
		return get_failure("", "model_failed")
	return parse_answer(answer)


def get_image_file(file_url: str):
	# File rows share a file_url when their content is the same: take the caller's fresh upload
	name = frappe.db.get_value(
		"File",
		{
			"file_url": file_url,
			"owner": frappe.session.user,
			"is_private": 1,
			"attached_to_name": ("is", "not set"),
		},
		"name",
		order_by="creation desc",
	)
	if not name:
		frappe.throw(_("Upload the screenshot first"), frappe.DoesNotExistError)
	file = frappe.get_doc("File", name)
	file.check_permission("read")
	extension = "." + (file.file_name or "").rpartition(".")[2].lower()
	if extension not in IMAGE_TYPES:
		frappe.throw(_("Use a PNG, JPG or WebP image of the form"))
	if (file.file_size or 0) > IMAGE_MAX_BYTES:
		frappe.throw(_("Use an image under 5 MB"))
	return file


def get_image(file) -> tuple[bytes, str]:
	"""The image as the model gets it: at most IMAGE_MAX_SIDE px a side; empty when it is not an image."""
	from PIL import Image, UnidentifiedImageError

	content = file.get_content()
	# File decodes a text file to str: not an image
	if not isinstance(content, bytes):
		return b"", ""
	try:
		picture = Image.open(io.BytesIO(content))
		if picture.width * picture.height > IMAGE_MAX_PIXELS:
			return b"", ""
		picture.load()
	except (UnidentifiedImageError, OSError, Image.DecompressionBombError):
		return b"", ""
	if max(picture.size) <= IMAGE_MAX_SIDE and picture.format in ("PNG", "JPEG", "WEBP"):
		return content, Image.MIME[picture.format]
	picture.thumbnail((IMAGE_MAX_SIDE, IMAGE_MAX_SIDE))
	output = io.BytesIO()
	picture.convert("RGB").save(output, "JPEG", quality=90)
	return output.getvalue(), "image/jpeg"


def ask_model(image: bytes, mime_type: str) -> str:
	"""One turn of the setup agent's Flow model with the image; its reply's text."""
	from flow_harness.events import AttachmentContent, TextContent, UserMessage
	from flow_harness.model import ModelRequest, get_model
	from frappe.flow.lib.model import agent_model, model_config

	config = model_config(agent_model(SETUP_AGENT))
	model = get_model(
		config["model"],
		api=config.get("api"),
		api_key=config.get("api_key"),
		api_base=config.get("api_base"),
		params=config.get("model_params"),
	)
	attachment = AttachmentContent(id="form", name="form", mime_type=mime_type, size=len(image), kind="image")
	request = ModelRequest(
		messages=[UserMessage(content=[TextContent(text="Describe this form."), attachment])],
		system_prompt=PROMPT,
		max_output_tokens=MAX_OUTPUT_TOKENS,
		resolve_attachment=lambda _id: image,
	)
	return asyncio.run(asyncio.wait_for(get_reply(model, request), MODEL_TIMEOUT))


async def get_reply(model, request) -> str:
	from flow_harness.events import AssistantMessage

	reply = None
	async for event in model.run(request):
		if isinstance(event, AssistantMessage):
			reply = event
	if reply is None or reply.stop_reason in ("error", "aborted"):
		raise RuntimeError(reply.error_message if reply else "no reply")
	return reply.text


def parse_answer(answer: str) -> dict:
	"""The model's JSON as read_form's copy: sections and fields bounded, Lead fields matched."""
	data = load_json(answer)
	if data is None:
		return get_failure("", "unreadable")
	sections, fields = get_layout(data)
	if not data.get("is_form") or not fields:
		return get_failure("", "not_a_form")
	form_matcher.match_lead_fields(fields)
	return {
		"url": "",
		"title": clean_text(str(data.get("title") or "")),
		"sections": get_public_sections(sections),
		"fields": [get_public_field(field) for field in fields[:FIELDS_LIMIT]],
		"more_fields": max(len(fields) - FIELDS_LIMIT, 0),
		"reason": "",
		"provider": "",
	}


def load_json(answer: str) -> dict | None:
	match = re.search(r"\{.*\}", answer or "", re.S)
	try:
		data = json.loads(match.group(0)) if match else None
	except ValueError:
		return None
	return data if isinstance(data, dict) else None


def get_layout(data: dict) -> tuple[list[dict], list[dict]]:
	"""Sections from the model's headings, split where fields go from half to full width or back, as read_form does."""
	headings = [
		clean_text(str(entry.get("label") or ""))
		for entry in as_list(data.get("sections"))
		if isinstance(entry, dict)
	] or [""]
	sections, fields = [], []
	for entry in as_list(data.get("fields")):
		field = get_field(entry)
		if field is None:
			continue
		half = entry.get("half") is True
		heading = headings[to_index(entry.get("section"), len(headings))]
		# past the limit, a field stays in the last section
		section = (
			sections[-1]
			if len(sections) == SECTIONS_LIMIT
			else get_section(sections, heading, 2 if half else 1)
		)
		field["section"] = len(sections) - 1
		field["column"] = 2 if half and entry.get("column") == 2 and section["columns"] == 2 else 1
		fields.append(field)
	return sections or [{"label": "", "columns": 1}], fields


def get_field(entry) -> dict | None:
	if not isinstance(entry, dict):
		return None
	label = clean_text(str(entry.get("label") or ""))
	kind = entry.get("type") if entry.get("type") in TYPES else "text"
	if not label or (kind == "checkbox" and CONSENT.search(label)):
		return None
	options = [clean_text(str(option)) for option in as_list(entry.get("options"))]
	return {
		"label": label,
		"type": kind,
		"required": entry.get("required") is True,
		"options": [option for option in options if option][:OPTIONS_LIMIT],
		"name": "",
		"autocomplete": "",
		"input_type": INPUT_TYPES.get(kind, "text"),
		"lead_field": "",
	}


def to_index(value, count: int) -> int:
	return value if isinstance(value, int) and 0 <= value < count else 0


def as_list(value) -> list:
	return value if isinstance(value, list) else []
