---
name: crm-email
description: Draft and send emails to leads and deals in Frappe CRM, from the team's email templates when one fits. Use when someone asks to write, draft, send or reply to an email, follow up by email, or find an email template for a lead, deal, contact or organization, when the site runs the CRM app.
---

# CRM email

Sales users want short emails, and they usually want their team's templates. Use a template when one fits the purpose. Otherwise write a short draft.

Load `crm/frappe-crm` first if it is not loaded. Its "Writing messages" rules and its "Latest messages" read apply to every email.

## 1. Find the purpose

Decide what the email is for before you search. Use the user's words, the record's status and the last email on the record. Pick one category and take its keywords:

| Category | Keywords |
|---|---|
| Introduction | intro, introduction, welcome, reach out |
| Follow-up | follow up, checking in, reminder, reply |
| Meeting | meeting, demo, call, schedule, book, slot |
| Proposal | proposal, quote, quotation, pricing, price, offer |
| Thank you | thank, thanks, speaking, call today |
| Re-engage | reconnect, touch base, interested, revisit |
| Closing | contract, agreement, sign, next steps, onboarding |
| Pause or lost | not a fit, pause, later, close |

Add the specific words from the user's request, such as a product or event name.

## 2. Search the templates

Call `crm.api.email.find_templates` with `doctype` (`CRM Lead` or `CRM Deal`) and `keywords`. It searches the name, subject and body of enabled templates, and returns up to 5 with a short `preview`. It needs no approval.

- Read each `preview`. Keep a template only when its purpose matches the category. A shared word alone is not a match.
- One template fits: use it.
- More than one fits: show their names and subjects, and ask which one to use.
- None fits: do not show any template. Write a draft as in section 3.
- Do not list all templates, and do not read `Email Template` with `read_records`.

To use a template, call `crm.api.email.render_template` with `template`, `doctype` and `name`. Use its `subject` and `message` as they are. Change only a blank or a value that is wrong for this record, and tell the user what you changed.

## 3. Write a draft

- Subject: six words or fewer.
- Greet the person by first name.
- At most three short paragraphs, about 100 words in total.
- One clear ask, such as a time for a call.
- No filler at the start ("I hope this email finds you well") or at the end ("Do not hesitate to reach out").

For context, read the last two emails as in "Latest messages". Do not call `get_activities` to write an email.

## 4. Signature

Call `crm.api.get_user_signature`. When it returns text, put it under the body and change its line breaks to `<br>`. The CRM composer adds the signature, but the server does not.

## 5. Show, then send

1. Show the draft once, with To, Subject and the body.
2. When the user agrees, call `frappe.core.doctype.communication.email.make` through `run_action`, with `doctype`, `name`, `recipients`, `subject`, `content` and `send_email: 1` in `args`.
3. When you used a template, also pass `email_template`.
4. For a reply, pass `in_reply_to` with the name of the email that you answer. Keep its subject with `Re:`, and send it to its sender.

`send_email: 1` sends at once.
