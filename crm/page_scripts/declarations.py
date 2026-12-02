TYPE_NAMES = {"string": "string", "boolean": "boolean", "array": "any[]", "object": "object"}
LINE_WIDTH = 100
PREAMBLE = "type Value<T> = T | ((page: Page) => T)\ntype MethodPath = string"


class PageDeclarations:
	"""The schema of one page as TypeScript declarations: the `ts` form of the script context.

	Built from the same schema and site names as the JSON form, through its ContextWriter.
	"""

	def __init__(self, writer):
		self.writer = writer
		self.schema = writer.schema

	def get(self) -> dict:
		kinds = [self.declare_kind(kind) for kind in self.writer.kinds]
		parts = [PREAMBLE, *self.declare_linked_list(), self.declare_page(), *kinds, self.declare_script()]
		return {"types": "\n".join(parts)}

	def declare_linked_list(self) -> list[str]:
		kinds = [self.schema.get_kind(kind)["properties"] for kind in self.writer.kinds]
		if not any("linkedList" in properties for properties in kinds):
			return []
		return [f"type LinkedList = {self.writer.linked_list}"]

	def declare_page(self) -> str:
		page = self.schema.json["page"]
		signatures = page["signatures"]
		lines = join_plain([declare_member(name, signatures.get(name)) for name in page["reads"]])
		groups = {}
		for command in page["commands"]:
			group, _, name = command.rpartition(".")
			groups.setdefault(group, []).append(declare_member(name, signatures.get(command, "()")))
		for group, members in groups.items():
			lines += join_plain(members) if not group else declare_group(group, members)
		return interface("Page", lines)

	def declare_kind(self, kind: str) -> str:
		lines = []
		for name, spec in self.schema.get_kind(kind)["properties"].items():
			note = f" // {spec['note']}" if spec.get("note") else ""
			if spec.get("handler") and spec["type"] == "function":
				lines.append(f"{name}?({', '.join(spec['args'])}){note}")
			else:
				lines.append(f"{name}?: {self.get_property_type(name, spec)}{note}")
		return interface(kind.capitalize(), join_plain(lines))

	def get_property_type(self, name: str, spec: dict) -> str:
		if spec.get("handler"):
			return f"MethodPath | (({', '.join(spec['args'])}) => any)"
		if spec.get("render"):
			return "(h, props) => any"
		if spec["type"] == "items":
			return f"Record<string, {spec['kind'].capitalize()}>"
		if name == "linkedList":
			value = "LinkedList"
		else:
			types = spec["type"] if isinstance(spec["type"], list) else [spec["type"]]
			value = " | ".join(TYPE_NAMES[t] for t in types)
		return value if spec.get("function") is False else f"Value<{value}>"

	def declare_script(self) -> str:
		lines = []
		for name, key in self.schema.keys.items():
			lines += self.declare_key(name, key)
		for name, spec in self.schema.handlers.items():
			note = f" // {spec['note']}" if spec.get("note") else ""
			lines.append(f"{name}?({', '.join(spec['args'])}){note}")
		return interface("PageScript", lines)

	def declare_key(self, name: str, key: dict) -> list[str]:
		facts = self.writer.describe_key(name, key)
		if key["shape"] == "list":
			return [f"{name}?: string[] // {facts['note']}"]
		if key["shape"] == "order":
			lists = "; ".join(f"{list_name}?: string[]" for list_name in facts["lists"])
			return [f"{name}?: {{ {lists} }} // {facts['note']}"]
		return [f"// {describe_facts(facts)}", f"{name}?: Record<string, {facts['kind'].capitalize()}>"]


def describe_facts(facts: dict) -> str:
	"""A key's facts from the JSON form, as one comment."""
	if "tables" in facts:
		tables = "; ".join(f"{table}: {', '.join(columns)}" for table, columns in facts["tables"].items())
		return f"{facts['names']} Tables: {tables or 'none'}."
	when = "; ".join(f"{name}: {text}" for name, text in facts.get("when", {}).items())
	parts = [f"builtin: {', '.join(facts['builtin']) or 'none'}" + (f" (only if {when})" if when else "")]
	if facts.get("builtinTakes"):
		parts.append(f"builtin takes {', '.join(facts['builtinTakes'])}")
	if facts.get("notHere"):
		parts.append(f"not here: {', '.join(facts['notHere'])}")
	parts.append(f"add with {facts['addWith'] or 'nothing: no item can be added'}")
	return ". ".join(parts) + (f". {facts['note']}" if facts.get("note") else ".")


def declare_member(name: str, signature: str | None) -> str:
	"""One Page member from its signature text: `(args) note` is a method, `{type} note` a typed read."""
	if not signature:
		return name
	if signature[0] not in "({":
		return f"{name} // {signature}"
	end = find_closing(signature)
	head, note = signature[: end + 1], signature[end + 1 :].strip()
	member = f"{name}{head}" if head[0] == "(" else f"{name}: {head}"
	return f"{member} // {note}" if note else member


def declare_group(group: str, members: list[str]) -> list[str]:
	if any("//" in member for member in members):
		return [f"{group}: {{", *indent(members), "}"]
	return [f"{group}: {{ {'; '.join(members)} }}"]


def join_plain(members: list[str]) -> list[str]:
	"""Members without a comment share lines of up to LINE_WIDTH characters; commented ones follow."""
	lines = []
	for member in (member for member in members if "//" not in member):
		if lines and len(lines[-1]) + len(member) + 2 <= LINE_WIDTH:
			lines[-1] += f"; {member}"
		else:
			lines.append(member)
	return lines + [member for member in members if "//" in member]


def find_closing(text: str) -> int:
	depth = 0
	for position, character in enumerate(text):
		depth += {"(": 1, "{": 1, ")": -1, "}": -1}.get(character, 0)
		if depth == 0:
			return position
	raise ValueError(f"Unbalanced signature in schema.json: {text}")


def interface(name: str, lines: list[str]) -> str:
	return "\n".join([f"interface {name} {{", *indent(lines), "}"])


def indent(lines: list[str]) -> list[str]:
	return [f"  {line}" for line in lines]
