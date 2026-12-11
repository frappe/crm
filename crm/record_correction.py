# Copyright (c) 2026, Frappe Technologies Pvt. Ltd. and contributors
# For license information, please see license.txt

import re
import sqlite3
from collections import defaultdict

import frappe
from frappe.search.sqlite_search import SQLiteSearchIndexMissingError

from crm.record_search import MIN_QUERY_LENGTH, RECORD_SEARCHES, can_serve, fold

# Words of letters split by one space, apostrophe or hyphen: never an ID, a number, an email or a
# phone number, which a near spelling would turn into another record's.
CORRECTABLE_TEXT = re.compile(r"[^\W\d_]+(?:[ '\-][^\W\d_]+)*")
# One edit of a 32-character text makes about 1,800 texts to weigh, in memory.
MAX_CORRECTABLE_LENGTH = 32
ALPHABET = "abcdefghijklmnopqrstuvwxyz"
# Of those, the likeliest few per index are looked up, each counted up to the cap.
CHECKED_PER_INDEX = 8
MATCH_CAP = 100


def is_correctable(query: str) -> bool:
	return (
		MIN_QUERY_LENGTH <= len(query) <= MAX_CORRECTABLE_LENGTH
		and can_serve(query)
		and bool(CORRECTABLE_TEXT.fullmatch(query))
	)


def get_correction(query: str, doctypes: list[str]) -> str | None:
	"""The text one edit (a letter added, removed, changed, or two swapped) from `query` that the
	record indexes of `doctypes` hold most often, folded as the index holds it, and not only as part
	of another such text; None when there is none. The caller reads its rows with frappe.get_list, which checks permissions."""
	if not is_correctable(query):
		return None
	edits = {edit: get_trigrams(edit) for edit in get_edits(fold(query))}
	counts = defaultdict(int)
	for doctype in doctypes:
		for candidate, count in get_close_matches(doctype, edits).items():
			counts[candidate] += count
	# "vexle" is found wherever "vexley" is: the fragment of a longer find is no spelling
	whole = [text for text in counts if not any(text != other and text in other for other in counts)]
	return max(whole, key=counts.get) if whole else None


def get_close_matches(doctype: str, edits: dict[str, set[str]]) -> dict[str, int]:
	search = RECORD_SEARCHES[doctype]()
	try:
		trigrams = search.get_trigram_counts()
		if not trigrams:
			return {}
		return search.count_matches(get_likely_edits(edits, trigrams), MATCH_CAP)
	except (sqlite3.Error, SQLiteSearchIndexMissingError):
		frappe.log_error(title=f"CRM record search correction failed for {doctype}")
		return {}


def get_likely_edits(edits: dict[str, set[str]], trigrams: dict[str, int]) -> list[str]:
	"""The edits whose every trigram the index holds, the ones with the most common rarest trigram
	first: such a text is the likeliest to be found at all."""
	weighed = []
	for edit, edit_trigrams in edits.items():
		rarest = min(trigrams.get(trigram, 0) for trigram in edit_trigrams)
		if rarest:
			weighed.append((-rarest, edit))
	return [edit for _rarest, edit in sorted(weighed)[:CHECKED_PER_INDEX]]


def get_edits(text: str) -> set[str]:
	"""Every text one letter added, removed, changed, or two neighbours swapped away."""
	letters = set(ALPHABET) | {char for char in text if char.isalpha()}
	splits = [(text[:index], text[index:]) for index in range(len(text) + 1)]
	edits = {left + right[1:] for left, right in splits if right}
	edits |= {left + right[1] + right[0] + right[2:] for left, right in splits if len(right) > 1}
	edits |= {left + letter + right[1:] for left, right in splits if right for letter in letters}
	edits |= {left + letter + right for left, right in splits for letter in letters}
	return {edit for edit in edits if len(edit.strip()) >= MIN_QUERY_LENGTH} - {text}


def get_trigrams(text: str) -> set[str]:
	return {text[index : index + 3] for index in range(len(text) - 2)}
