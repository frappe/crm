# Copyright (c) 2026, Frappe Technologies Pvt. Ltd. and contributors
# For license information, please see license.txt

"""Which conditions (depends_on, mandatory_depends_on, read_only_depends_on) a web form field may have.

Expressions are parsed, never executed: doc/parent access, literals, comparisons, && || !
and parentheses.
"""

import re

import frappe
from frappe import _
from frappe.utils import cint

_NUMBER = re.compile(r"-?\d+(?:\.\d+)?")
_FIELD_NAME = re.compile(r"\w+")
_NAME = re.compile(r"[A-Za-z_$][\w$]*")
_OPERATORS = ("===", "!==", "==", "!=", "<=", ">=", "<", ">")
_UNDEFINED = object()


class _Unsupported(Exception):
	pass


def is_plain_condition(condition) -> bool:
	"""Whether a condition is empty, a field name or an expression this parser reads in full.

	Frappe's own page of a published form runs an "eval:" condition as JavaScript, so a
	condition someone saves must hold nothing else."""
	if not condition:
		return True
	if not isinstance(condition, str):
		return False
	if not condition.startswith("eval:"):
		return bool(_FIELD_NAME.fullmatch(condition))
	try:
		_Parser(condition[5:], {}).parse()
	except (_Unsupported, RecursionError):
		return False
	return True


def _coerce(value) -> bool:
	"""JavaScript truthiness: "0" is true, "" and 0 are false."""
	if value is _UNDEFINED or value is None:
		return False
	if isinstance(value, list | tuple | dict):
		return len(value) > 0
	return bool(value)


def _number(value):
	if isinstance(value, bool):
		return int(value)
	if isinstance(value, int | float):
		return value
	if isinstance(value, str):
		value = value.strip()
		if value == "":
			return 0
		try:
			return float(value)
		except ValueError:
			return None
	return None


def _loose_equal(a, b) -> bool:
	"""JavaScript ==, for the values a form holds (strings, numbers, booleans, null)."""
	a = None if a is _UNDEFINED else a
	b = None if b is _UNDEFINED else b
	if a is None or b is None:
		return a is None and b is None
	if isinstance(a, str) and isinstance(b, str):
		return a == b
	left, right = _number(a), _number(b)
	if left is None or right is None:
		return False
	return left == right


def _compare(op, a, b) -> bool:
	if op in ("==", "==="):
		return _loose_equal(a, b)
	if op in ("!=", "!=="):
		return not _loose_equal(a, b)
	if isinstance(a, str) and isinstance(b, str):
		left, right = a, b
	else:
		left, right = _number(a), _number(b)
		if left is None or right is None:
			return False
	return {"<": left < right, "<=": left <= right, ">": left > right, ">=": left >= right}[op]


class _Parser:
	def __init__(self, src: str, doc: dict):
		self.src, self.i, self.doc = src, 0, doc

	def parse(self):
		value = self.or_expr()
		self.ws()
		if self.i < len(self.src):
			raise _Unsupported("trailing input")
		return value

	def ws(self):
		while self.i < len(self.src) and self.src[self.i].isspace():
			self.i += 1

	def starts(self, token: str) -> bool:
		self.ws()
		return self.src.startswith(token, self.i)

	def or_expr(self):
		left = self.and_expr()
		while self.starts("||"):
			self.i += 2
			right = self.and_expr()
			left = _coerce(left) or _coerce(right)
		return left

	def and_expr(self):
		left = self.comparison()
		while self.starts("&&"):
			self.i += 2
			right = self.comparison()
			left = _coerce(left) and _coerce(right)
		return left

	def comparison(self):
		left = self.primary()
		self.ws()
		for op in _OPERATORS:
			if self.src.startswith(op, self.i):
				self.i += len(op)
				return _compare(op, left, self.primary())
		return left

	def primary(self):
		self.ws()
		if self.starts("("):
			self.i += 1
			value = self.or_expr()
			if not self.starts(")"):
				raise _Unsupported("expected )")
			self.i += 1
			return value
		if self.starts("!") and not self.src.startswith("!=", self.i):
			self.i += 1
			return not _coerce(self.primary())
		if self.i >= len(self.src):
			raise _Unsupported("unexpected end")
		quote = self.src[self.i]
		if quote in ("'", '"'):
			return self.string(quote)
		if number := _NUMBER.match(self.src, self.i):
			self.i = number.end()
			return float(number.group())
		name = _NAME.match(self.src, self.i)
		if not name:
			raise _Unsupported("unexpected token")
		self.i = name.end()
		word = name.group()
		if word in ("true", "false", "null"):
			return {"true": True, "false": False, "null": None}[word]
		if word not in ("doc", "parent"):
			raise _Unsupported(f"unknown identifier: {word}")
		return self.members(self.doc)

	def string(self, quote: str) -> str:
		self.i += 1
		out = []
		while self.i < len(self.src) and self.src[self.i] != quote:
			if self.src[self.i] == "\\":
				self.i += 1
			if self.i < len(self.src):
				out.append(self.src[self.i])
			self.i += 1
		self.i += 1
		return "".join(out)

	def members(self, base):
		while True:
			self.ws()
			if self.src.startswith(".", self.i):
				self.i += 1
				name = _NAME.match(self.src, self.i)
				if not name:
					raise _Unsupported("bad member")
				self.i = name.end()
				base = self.member(base, name.group())
			elif self.src.startswith("[", self.i):
				self.i += 1
				key = self.or_expr()
				if not self.starts("]"):
					raise _Unsupported("expected ]")
				self.i += 1
				base = self.member(base, key)
			else:
				return base

	@staticmethod
	def member(base, key):
		if isinstance(base, dict):
			return base.get(str(key), _UNDEFINED)
		# as in JavaScript, where text and lists have a length
		if key == "length" and isinstance(base, str | list | tuple):
			return len(base)
		return _UNDEFINED
