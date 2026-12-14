FUNCTION = "<fn>"
UNKNOWN = "<?>"
ITEM_LABELS = {
	"header": "header action",
	"quickActions": "quick action",
	"tabs": "tab",
	"panelSections": "side panel section",
	"rowActions": "row action",
	"bulkActions": "bulk action",
	"switches": "switch",
}
NAME_LISTS = {
	"fetch": "Loads fields",
	"counts": "Shows counts",
	"cardActions": "Card + adds",
	"activityTabs": "Always shows tabs",
}
CARD_KEYS = ("title", "subtitle", "body")
HANDLER_LABELS = {"onOpen": "on open", "beforeSave": "before save", "afterSave": "after save"}


def get_summary(definition: dict, builtin_names: dict[str, list[str]]) -> str:
	"""One line on what a page script does, from the checker's outline of its default export.

	builtin_names: the built-in item names of each items key on this page; other keys are left out.
	"""
	sentences = []
	for key, label in ITEM_LABELS.items():
		if key in builtin_names and isinstance(definition.get(key), dict):
			sentences += get_item_sentences(definition[key], label, builtin_names.get(key, []))
	sentences += get_other_sentences(definition)
	return " ".join(sentences) or "Does nothing."


def get_item_sentences(items: dict, label: str, builtin: list[str]) -> list[str]:
	added, hidden, hidden_by_condition, changed = [], [], [], []
	for name, item in items.items():
		if not isinstance(item, dict):
			continue
		if name not in builtin:
			added.append(describe_added(name, item))
			continue
		if item.get("hidden") is True:
			hidden.append(f"'{name}'")
		elif item.get("hidden") in (FUNCTION, UNKNOWN):
			hidden_by_condition.append(f"'{name}'")
		if set(item) - {"hidden"}:
			changed.append(f"'{name}'")
	return [
		sentence
		for sentence in (
			join_sentence("Adds", label, added),
			join_sentence("Hides", label, hidden),
			join_sentence("Hides", label, hidden_by_condition, " by condition"),
			join_sentence("Changes", label, changed),
		)
		if sentence
	]


def describe_added(name: str, item: dict) -> str:
	text = f"'{item['label']}'" if isinstance(item.get("label"), str) else f"'{name}'"
	if isinstance(item.get("run"), str) and item["run"] not in (FUNCTION, UNKNOWN):
		text += f" (calls {item['run']})"
	elif isinstance(item.get("linkedList"), dict) and isinstance(item["linkedList"].get("doctype"), str):
		text += f" (lists {item['linkedList']['doctype']})"
	elif isinstance(item.get("items"), dict):
		text += f" (a menu of {len(item['items'])})"
	return text


def get_other_sentences(definition: dict) -> list[str]:
	sentences = []
	statuses = definition.get("statuses")
	if isinstance(statuses, list):
		sentences.append("Sets statuses " + ", ".join(f"'{status}'" for status in statuses) + ".")
	elif statuses is not None:
		sentences.append("Sets statuses by condition.")
	if isinstance(definition.get("order"), dict):
		for list_name, names in definition["order"].items():
			if isinstance(names, list):
				sentences.append(f"Moves {list_name} " + ", ".join(f"'{n}'" for n in names) + " first.")
	if isinstance(definition.get("fields"), dict) and definition["fields"]:
		sentences.append("Changes fields " + ", ".join(definition["fields"]) + ".")
	sentences += get_list_sentences(definition)
	handlers = [label for name, label in HANDLER_LABELS.items() if name in definition]
	if handlers:
		sentences.append("Runs " + ", ".join(handlers) + ".")
	return sentences


def get_list_sentences(definition: dict) -> list[str]:
	"""The List, Kanban and Cards keys that are not items a script adds."""
	sentences = get_card_sentences(definition)
	if isinstance(definition.get("columns"), dict) and definition["columns"]:
		sentences.append("Changes columns " + ", ".join(definition["columns"]) + ".")
	create = definition.get("create")
	if isinstance(create, dict) and "component" not in create:
		sentences.append("Changes New: " + ", ".join(create) + ".")
	elif create is not None:
		sentences.append("Replaces New.")
	if isinstance(definition.get("emptyState"), dict):
		sentences.append("Sets the empty list's text.")
	for key, verb in NAME_LISTS.items():
		if isinstance(definition.get(key), list):
			sentences.append(f"{verb} " + ", ".join(str(name) for name in definition[key]) + ".")
	return sentences


def get_card_sentences(definition: dict) -> list[str]:
	"""What a cards.js puts on a card, such as "Card shows title title; body content (3 lines)"."""
	parts = [f"{key} {definition[key]}" for key in CARD_KEYS if isinstance(definition.get(key), str)]
	if parts and parts[-1].startswith("body ") and isinstance(definition.get("bodyLines"), int):
		parts[-1] += f" ({definition['bodyLines']} lines)"
	if isinstance(definition.get("footer"), list) and definition["footer"]:
		parts.append("footer " + ", ".join(str(name) for name in definition["footer"]))
	return ["Card shows " + "; ".join(parts) + "."] if parts else []


def join_sentence(verb: str, label: str, names: list[str], suffix: str = "") -> str:
	if not names:
		return ""
	noun = label if len(names) == 1 else f"{label}s"
	return f"{verb} {noun} {', '.join(names)}{suffix}."


def get_old_summary(outline: dict | None) -> str:
	"""One line on an old-format script, from its classes and functions."""
	if not outline:
		return "Old-format script; it could not be read."
	parts = [f"Class {c['name']} ({', '.join(c['methods'])})" for c in outline["classes"]]
	parts += [f"function {name}" for name in outline["functions"]]
	return ("Old-format script: " + "; ".join(parts) + ".") if parts else "Old-format script."
