import re

# the frontend's rule, in frontend/src/pageScripts/core/source.js
EXPORT_DEFAULT = re.compile(r"^[ \t]*export\s+default\b", re.MULTILINE)
LINE_COMMENT = re.compile(r"^[ \t]*//.*$", re.MULTILINE)


def is_page_script(source: str | None) -> bool:
	"""Whether a script is a page script: it has a top-level `export default`. Any other script is old-format."""
	if not isinstance(source, str):
		return False
	return bool(EXPORT_DEFAULT.search(LINE_COMMENT.sub("", without_block_comments(source))))


def without_block_comments(source: str) -> str:
	"""The source without its `/* ... */` comments, in one pass; an unclosed `/*` stays."""
	parts, start = [], 0
	while (opening := source.find("/*", start)) != -1:
		closing = source.find("*/", opening + 2)
		# no later `/*` can close either
		if closing == -1:
			break
		parts.append(source[start:opening])
		start = closing + 2
	parts.append(source[start:])
	return "".join(parts)
