"""Build the static Explore CRM feed. Run from the repository root with PYTHONPATH=."""

import argparse
from pathlib import Path

from crm.explore_content.catalog import CHANNELS, bundled, encode


def write_feed(destination: Path) -> None:
	"""Write channel manifests and content-addressed article documents."""
	manifest, articles = bundled()
	for channel in sorted(CHANNELS):
		entries = [
			entry for entry in manifest["entries"] if entry["kind"] != "release" or entry["channel"] == channel
		]
		ids = {entry["id"] for entry in entries}
		if any(set(entry["related"]) - ids for entry in entries):
			raise ValueError(f"Missing article reference in {channel}")
		write_document(destination / channel / "manifest.json", {"schema": 1, "entries": entries})
	for revision, article in articles.items():
		write_document(destination / "articles" / f"{revision}.json", article)


def write_document(path: Path, document: dict) -> None:
	"""Write the canonical JSON representation."""
	path.parent.mkdir(parents=True, exist_ok=True)
	path.write_bytes(encode(document))


if __name__ == "__main__":
	parser = argparse.ArgumentParser(description=__doc__)
	parser.add_argument("destination", type=Path)
	write_feed(parser.parse_args().destination)
