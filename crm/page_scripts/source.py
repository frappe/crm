import re

# the frontend's rule, in frontend/src/pageScripts/core/source.js
EXPORT_DEFAULT = re.compile(r"^[ \t]*export\s+default\b", re.MULTILINE)
BLOCK_COMMENT = re.compile(r"/\*[\s\S]*?\*/")
LINE_COMMENT = re.compile(r"^[ \t]*//.*$", re.MULTILINE)


def is_page_script(source: str | None) -> bool:
	"""Whether a script is a page script: it has a top-level `export default`. Any other script is old-format."""
	if not isinstance(source, str):
		return False
	return bool(EXPORT_DEFAULT.search(LINE_COMMENT.sub("", BLOCK_COMMENT.sub("", source))))
