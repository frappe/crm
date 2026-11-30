import frappe
from frappe.core.doctype.user.test_user import test_user
from frappe.tests import IntegrationTestCase

from crm.api.comment import add_comment


class TestCommentAPI(IntegrationTestCase):
	def test_comment_email_is_the_users_email(self):
		todo = frappe.get_doc({"doctype": "ToDo", "description": "comment author"}).insert()
		with test_user(roles=["System Manager"], generated_id=True) as user, self.set_user(user.name):
			comment = add_comment("ToDo", todo.name, "Hello")

		self.assertEqual(comment.comment_email, user.email)
