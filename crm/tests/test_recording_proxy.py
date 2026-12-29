from unittest.mock import MagicMock, patch

import frappe
from frappe.core.doctype.user.test_user import test_user
from frappe.tests import IntegrationTestCase

from crm.api.integrations.ui import get_recording_url
from crm.integrations import api as old_integrations


class TestRecordingProxyType(IntegrationTestCase):
	def get_recording(self, content_type, get_recording=get_recording_url):
		headers = {"Content-Length": "4"}
		if content_type is not None:
			headers["Content-Type"] = content_type
		upstream = MagicMock(status_code=200, headers=headers)
		upstream.iter_content.return_value = [b"body"]
		with test_user(roles=["Sales User"], generated_id=True) as user:
			call_log = frappe.get_doc(
				{
					"doctype": "CRM Call Log",
					"id": frappe.generate_hash(length=10),
					"type": "Outgoing",
					"status": "Completed",
					"from": "+0987654321",
					"to": "+1234567890",
					"caller": user.name,
					"recording_url": "https://recordings.example.com/call",
				}
			).insert(ignore_permissions=True)
			frappe.set_user(user.name)
			try:
				with (
					patch.object(frappe.local, "request", frappe._dict(headers={}), create=True),
					patch("crm.integrations.recording._fetch_recording", return_value=upstream),
				):
					return get_recording(call_log.name)
			finally:
				frappe.set_user("Administrator")

	def test_audio_and_video_play_inline(self):
		for content_type in ("audio/mpeg", "audio/wav", "audio/x-wav", "video/mp4"):
			with self.subTest(content_type=content_type):
				response = self.get_recording(content_type)
				self.assertEqual(response.headers["Content-Type"], content_type)
				self.assertNotIn("Content-Disposition", response.headers)
				self.assertEqual(response.headers["Content-Length"], "4")
				self.assertEqual(b"".join(response.response), b"body")

	def test_a_closed_recording_can_be_played_again(self):
		with patch("crm.integrations.recording.MAX_STREAMS_PER_USER", 1):
			for _attempt in range(3):
				self.get_recording("audio/mpeg").close()

	def test_only_the_bare_media_type_is_sent(self):
		for content_type in ("Audio/MPEG; charset=binary", "audio/mpeg;name=x"):
			with self.subTest(content_type=content_type):
				response = self.get_recording(content_type)
				self.assertEqual(response.headers["Content-Type"], "audio/mpeg")
				self.assertNotIn("Content-Disposition", response.headers)

	def test_missing_type_plays_as_mpeg(self):
		response = self.get_recording(None)
		self.assertEqual(response.headers["Content-Type"], "audio/mpeg")
		self.assertNotIn("Content-Disposition", response.headers)

	def test_other_types_are_a_download(self):
		for content_type in (
			"text/html",
			"text/html; charset=utf-8",
			"image/svg+xml",
			"application/xml",
			"audio/x-unknown",
			"audio/mpeg, text/html",
			"audio/mpeg; x=1, text/html",
		):
			with self.subTest(content_type=content_type):
				response = self.get_recording(content_type)
				self.assertEqual(response.headers["Content-Type"], "application/octet-stream")
				self.assertEqual(response.headers["Content-Disposition"], "attachment")

	def test_every_recording_is_sandboxed(self):
		for content_type in ("audio/mpeg", "text/html"):
			with self.subTest(content_type=content_type):
				response = self.get_recording(content_type)
				self.assertEqual(response.headers["X-Content-Type-Options"], "nosniff")
				self.assertEqual(response.headers["Content-Security-Policy"], "sandbox")

	def test_old_path_is_a_download_too(self):
		response = self.get_recording("text/html", get_recording=old_integrations.get_recording_url)
		self.assertEqual(response.headers["Content-Type"], "application/octet-stream")
		self.assertEqual(response.headers["Content-Disposition"], "attachment")
