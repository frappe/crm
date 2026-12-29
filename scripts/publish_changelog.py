"""Submit the changelog page of a feature release to the CRM docs for review.

Usage: python scripts/publish_changelog.py v16.10.0 [--dry-run]
Needs `gh` signed in, plus WIKI_API_KEY and WIKI_API_SECRET unless it is a dry run.
"""

import json
import os
import re
import subprocess
import sys
from urllib.request import Request, urlopen

REPO = "frappe/crm"
WIKI = "https://docs.frappe.io"
SPACE = "22qcan55rk"
SECTION = "What's New"
CHANGE_REQUEST = "wiki.frappe_wiki.doctype.wiki_change_request.wiki_change_request"

FEATURE_RELEASE = re.compile(r"v(\d+)\.(\d+)\.0")
CHANGE = re.compile(
	r"\* (?P<type>feat|fix|perf)(?:\((?P<scope>[^)]*)\))?!?: (?P<text>.+) by @\S+ in \S+$", re.I
)
BACKPORT = re.compile(r"\s*\((?:manual )?backport[^)]*\)", re.I)
GROUPS = {"feat": "New", "perf": "Faster", "fix": "Fixed"}
SKIPPED_SCOPES = {"ci", "deps", "test"}


def main(tag: str, dry_run: bool) -> None:
	version = FEATURE_RELEASE.fullmatch(tag)
	if not version:
		return print(f"{tag} is not a feature release")
	if int(version[1]) < newest_major():
		return print(f"{tag} is not from the newest release line")
	changes = parse_notes(release_notes(tag))
	if not changes["feat"]:
		return print(f"{tag} has no new features")
	content = render(tag, changes)
	print(content)
	if not dry_run:
		submit(tag, content)


def newest_major() -> int:
	tags = gh(f"repos/{REPO}/tags", "--paginate", "-q", ".[].name").split()
	return max(int(match[1]) for tag in tags if (match := FEATURE_RELEASE.fullmatch(tag)))


def release_notes(tag: str) -> str:
	"""Return the pull requests since the previous feature release, patch releases included."""
	major, minor = FEATURE_RELEASE.fullmatch(tag).groups()
	fields = ["-f", f"tag_name={tag}"]
	if int(minor):
		fields += ["-f", f"previous_tag_name=v{major}.{int(minor) - 1}.0"]
	return gh(f"repos/{REPO}/releases/generate-notes", "-X", "POST", *fields, "-q", ".body")


def gh(*args: str) -> str:
	return subprocess.run(["gh", "api", *args], check=True, stdout=subprocess.PIPE, text=True).stdout


def parse_notes(notes: str) -> dict[str, list[str]]:
	changes = {kind: [] for kind in GROUPS}
	for line in notes.splitlines():
		change = CHANGE.match(line)
		if not change or (change["scope"] or "").lower() in SKIPPED_SCOPES:
			continue
		text = BACKPORT.sub("", change["text"]).strip().replace("<", "&lt;")
		text = text[0].upper() + text[1:]
		if text not in changes[change["type"].lower()]:
			changes[change["type"].lower()].append(text)
	return changes


def render(tag: str, changes: dict[str, list[str]]) -> str:
	counts = [count(changes["feat"], "new feature"), count(changes["perf"] + changes["fix"], "improvement")]
	parts = [" and ".join(text for text in counts if text) + "."]
	for kind, heading in GROUPS.items():
		if changes[kind]:
			parts.append(f"## {heading}\n\n" + "\n".join(f"- {text}" for text in changes[kind]))
	parts.append(f"[See the full release on GitHub](https://github.com/{REPO}/releases/tag/{tag})")
	return "\n\n".join(parts) + "\n"


def count(items: list[str], noun: str) -> str:
	return f"{len(items)} {noun}{'s' if len(items) != 1 else ''}" if items else ""


def submit(tag: str, content: str) -> None:
	"""Put the page on top of the section in a change request, for a person to review and merge."""
	major, minor = FEATURE_RELEASE.fullmatch(tag).groups()
	title, slug = f"CRM {major}.{minor}", f"v{major}-{minor}"
	request_title = f"Changelog for {title}"
	section = find_section(wiki("wiki.api.wiki_space.get_wiki_tree", space_id=SPACE)["children"])
	pending = wiki(f"{CHANGE_REQUEST}.list_open_change_requests", wiki_space=SPACE)
	ours = [request for request in pending if request["title"] == request_title]
	if has_page(section, slug) or any(request["status"] != "Draft" for request in ours):
		return print(f"{title} already has a changelog page or a change request")
	for draft in ours:  # left by a run that failed partway
		wiki(f"{CHANGE_REQUEST}.archive_change_request", name=draft["name"])

	request = wiki(f"{CHANGE_REQUEST}.create_change_request", wiki_space=SPACE, title=request_title)["name"]
	parent = section["doc_key"]
	page = wiki(
		f"{CHANGE_REQUEST}.create_cr_page",
		name=request,
		parent_key=parent,
		title=title,
		slug=slug,
		content=content,
	)
	order = [page, *(child["doc_key"] for child in section["children"])]
	wiki(f"{CHANGE_REQUEST}.reorder_cr_children", name=request, parent_key=parent, ordered_doc_keys=order)
	wiki(f"{CHANGE_REQUEST}.submit_change_request", name=request)
	print(f"Submitted {request} for review")


def find_section(tree: list[dict]) -> dict:
	for node in tree:
		if node["is_group"] and node["title"].replace("’", "'").lower() == SECTION.lower():
			return node
	sys.exit(f"Add a group called {SECTION!r} to the CRM space first")


def has_page(section: dict, slug: str) -> bool:
	return any((child["route"] or "").endswith(f"/{slug}") for child in section["children"])


def wiki(method: str, **params) -> dict | list | str | None:
	key, secret = os.environ["WIKI_API_KEY"], os.environ["WIKI_API_SECRET"]
	reads = method.endswith(("get_wiki_tree", "list_open_change_requests"))
	query = "?" + "&".join(f"{name}={value}" for name, value in params.items()) if reads else ""
	request = Request(
		f"{WIKI}/api/method/{method}{query}",
		data=None if reads else json.dumps(params).encode(),
		headers={
			"Authorization": f"token {key}:{secret}",
			"Content-Type": "application/json",
			"User-Agent": "FrappeCRM/changelog",
		},
	)
	with urlopen(request, timeout=60) as response:
		return json.load(response).get("message")


if __name__ == "__main__":
	main(sys.argv[1], "--dry-run" in sys.argv[2:])
