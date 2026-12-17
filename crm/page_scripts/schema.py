import json
import os
from functools import cache

SCHEMA_PATH = os.path.join(os.path.dirname(__file__), "schema.json")


@cache
def load_schema() -> dict:
	"""The page script schema the frontend engine and the checker read too."""
	with open(SCHEMA_PATH) as file:  # nosemgrep: frappe-security-file-traversal (a fixed path in the app)
		return json.load(file)


class PageSchema:
	"""The schema of one view of one doctype's page, as `frontend/src/pageScripts/core/schema.js` reads it."""

	def __init__(self, doctype: str, view: str):
		self.json = load_schema()
		self.doctype = doctype
		self.view = view
		self.page = self.json["pageOf"].get(doctype) or self.json["pageOf"]["*"]
		self.view_spec = self.json["views"].get(view)

	@property
	def is_supported(self) -> bool:
		return self.view_spec is not None

	@property
	def keys(self) -> dict:
		"""The keys that apply on this page, with their settings here."""
		if not self.is_supported:
			return {}
		return {name: key for name, key in self.view_spec["keys"].items() if self.page in key["pages"]}

	@property
	def handlers(self) -> dict:
		return self.view_spec["handlers"] if self.is_supported else {}

	@property
	def page_spec(self) -> dict:
		"""What `page` has in this view: its reads and commands, with the shared signatures and groups."""
		return {**self.json["page"], **self.view_spec["page"]}

	@property
	def levels(self) -> dict:
		return self.json["problems"]

	def get_key_on_page(self, key: str) -> dict:
		return self.keys[key]["pages"][self.page]

	def get_builtin_names(self, key: str) -> list[str]:
		return self.get_key_on_page(key).get("builtin", []) if key in self.keys else []

	def get_dynamic(self, key: str) -> dict | None:
		"""Where the key's other names come from on this site, such as the doctype's meta."""
		return self.get_key_on_page(key).get("dynamic") if key in self.keys else None

	def get_kind(self, name: str) -> dict:
		return self.json["kinds"][name]
