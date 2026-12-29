import { test, expect, Page } from '@playwright/test'
import { callMethod, createDoc, deleteDoc, getDoc, getList, uniqueSuffix } from '../helpers'

const VIEWS = 'crm.fcrm.doctype.crm_view_settings.crm_view_settings'
const LANDING = 'crm.api.home'
const PHONE = { width: 390, height: 844 }

// the integrations the page asks for once; Call shows only while one is on.
// Exotel, as Twilio would fetch a token from Twilio for its phone in the browser
async function setCalling(page: Page, enabled: boolean) {
	await page.route('**/crm.integrations.api.is_call_integration_enabled*', (route) =>
		route.fulfill({
			json: {
				message: {
					integrations: { exotel: enabled },
					default_calling_medium: null,
				},
			},
		}),
	)
}

/**
 * Contact on the generic pages (frappe/crm#3778): its old URLs, saved views,
 * default view, landing page, Deal links and old setupForm script keep
 * working, and its own extensions are on the record page.
 */
test.describe.serial('Contact on the generic pages', () => {
	const id = uniqueSuffix()
	const organization = `E2E Contact Org ${id}`
	const email = `e2e-contact-${id}@example.com`
	const otherEmail = `e2e-contact-other-${id}@example.com`
	let contact: string
	let looseContact: string
	let deal: string
	let event: string
	let view: string
	const script = `E2E Contact ${id}`
	const path = () => `/crm/contacts/${encodeURIComponent(contact)}`

	test.beforeAll(async ({ request }) => {
		await createDoc(request, 'CRM Organization', {
			organization_name: organization,
		})
		contact = (
			await createDoc<{ name: string }>(request, 'Contact', {
				first_name: `E2E Contact ${id}`,
				company_name: organization,
				email_ids: [{ email_id: email, is_primary: 1 }, { email_id: otherEmail }],
				phone_nos: [{ phone: '+91 90000 11111', is_primary_mobile_no: 1 }],
			})
		).name
		looseContact = (
			await createDoc<{ name: string }>(request, 'Contact', {
				first_name: `E2E Loose ${id}`,
			})
		).name
		// listed twice in its contacts table, it still shows and counts once
		deal = (
			await createDoc<{ name: string }>(request, 'CRM Deal', {
				organization,
				contacts: [{ contact }, { contact }],
			})
		).name
		// Connections shows only once a doctype that no tab lists links here
		event = (
			await createDoc<{ name: string }>(request, 'Event', {
				subject: `E2E Contact Event ${id}`,
				starts_on: '2030-01-01 10:00:00',
				event_participants: [{ reference_doctype: 'Contact', reference_docname: contact }],
			})
		).name
		// as the old Contacts page saved it, with its route name
		view = String(
			(
				await callMethod<{ name: string }>(request, `${VIEWS}.create`, {
					view: {
						label: `E2E Contacts ${id}`,
						doctype: 'Contact',
						type: 'list',
						route_name: 'Contacts',
						filters: { company_name: organization },
					},
				})
			).name,
		)
		await createDoc(request, 'CRM Form Script', {
			name: script,
			dt: 'Contact',
			view: 'Form',
			enabled: 1,
			script: `function setupForm({ doc }) { return { actions: [{ label: 'Old contact script button', onClick: () => {} }] } }`,
		})
	})

	test.afterAll(async ({ request }) => {
		await callMethod(request, `${LANDING}.set_landing_page`, { page: 'Home' })
		const remove = async (doctype: string, name?: string) => {
			if (name) await deleteDoc(request, doctype, name).catch(() => {})
		}
		await remove('CRM Form Script', script)
		await remove('CRM View Settings', view)
		await remove('Event', event)
		await remove('CRM Deal', deal)
		await remove('Contact', contact)
		await remove('Contact', looseContact)
		const created = await getList<{ name: string }>(request, 'Contact', {
			filters: { first_name: ['like', `E2E New ${id}%`] },
		})
		for (const { name } of created) await remove('Contact', name)
		await remove('CRM Organization', organization)
	})

	test('old list URLs open the generic list page', async ({ page }) => {
		await page.goto('/crm/contacts')
		await expect(page).toHaveURL(/\/crm\/contacts\/view\/\w+/)
		await expect(page.getByRole('banner').getByRole('link', { name: 'Contacts' })).toBeVisible()

		// the generic URLs of the doctype redirect to the old ones
		await page.goto('/crm/contact')
		await expect(page).toHaveURL(/\/crm\/contacts\/view\/\w+/)
		await page.goto(`/crm/contact/${encodeURIComponent(contact)}`)
		await expect(page).toHaveURL(path())
	})

	test('a saved view from the old page opens, as the default and as the landing page', async ({ page, request }) => {
		await page.goto(`/crm/contacts/view/list?view=${view}`)
		await expect(page.getByRole('banner').getByText(`E2E Contacts ${id}`)).toBeVisible()
		const row = page.getByRole('row').filter({ hasText: `E2E Contact ${id}` })
		await expect(row).toBeVisible()
		// the organization cell shows the organization by name, with its avatar
		await expect(row.getByText(organization, { exact: true })).toBeVisible()

		await callMethod(request, `${VIEWS}.set_as_default`, {
			name: view,
			doctype: 'Contact',
		})
		await page.goto('/crm/contacts')
		await expect(page).toHaveURL(new RegExp(`/crm/contacts/view/list\\?view=${view}$`))

		await callMethod(request, `${LANDING}.set_landing_page`, {
			page: 'Contacts',
		})
		await page.goto('/crm')
		await expect(page).toHaveURL(new RegExp(`/crm/contacts/view/list\\?view=${view}$`))
	})

	test('a Deal links to the contact on the generic record page', async ({ page }) => {
		await page.goto(`/crm/deals/${deal}`)
		await page.getByRole('button', { name: `More actions for E2E Contact ${id}` }).click()
		await page.getByRole('menuitem', { name: 'Open contact' }).click()
		await expect(page).toHaveURL(path())
		await expect(page.getByRole('tab', { name: /^Deals/ })).toHaveAttribute('aria-selected', 'true')
	})

	test('the record page has the Contact extensions and the old script button', async ({ page }) => {
		await setCalling(page, true)
		await page.goto(path())
		const tabs = page.getByRole('tab')
		await expect(tabs.first()).toHaveText(/^Deals\s*1/)
		await expect(page.getByRole('tab', { name: /^Connections/ })).toHaveCount(0)
		await expect(page.getByRole('tabpanel').getByRole('row').filter({ hasText: organization })).toHaveCount(1)

		const header = page.getByRole('banner')
		await expect(header.getByRole('button', { name: 'Old contact script button' })).toBeVisible()
		// Call is a quick action, not a header button
		await expect(header.getByRole('button', { name: /Call/ })).toHaveCount(0)
		await expect(page.getByRole('button', { name: 'Call', exact: true })).toBeVisible()

		// the Connections section leaves out the deals the Deals tab lists
		await expect(page.getByRole('button', { name: /^Connections/ })).toBeVisible()
		await expect(page.getByRole('button', { name: /^Deals/ })).toHaveCount(0)

		// the tab's action is at the end of the tab bar
		await page.getByRole('button', { name: 'New Deal' }).click()
		const dialog = page.getByRole('dialog')
		await expect(dialog.getByRole('heading', { name: 'Create Deal' })).toBeVisible()
		await expect(dialog.getByLabel('Organization', { exact: true })).toHaveValue(organization)
		await expect(dialog.getByLabel('Contact', { exact: true })).toHaveValue(`E2E Contact ${id}`)
	})

	test('Call hides with calling off, and without a mobile no', async ({ page }) => {
		await setCalling(page, false)
		await page.goto(path())
		await expect(page.getByRole('tab', { name: /^Deals/ })).toBeVisible()
		await expect(page.getByRole('button', { name: 'Comment', exact: true })).toBeVisible()
		await expect(page.getByRole('button', { name: 'Call', exact: true })).toHaveCount(0)

		await page.unroute('**/crm.integrations.api.is_call_integration_enabled*')
		await setCalling(page, true)
		await page.goto(`/crm/contacts/${encodeURIComponent(looseContact)}`)
		await expect(page.getByRole('button', { name: 'Comment', exact: true })).toBeVisible()
		await expect(page.getByRole('button', { name: 'Call', exact: true })).toHaveCount(0)

		// a mobile no added from the field brings Call back
		await page.locator('[data-label="Mobile Number"] [data-fieldname]').click()
		await page.getByRole('button', { name: 'Create New' }).click()
		await page.keyboard.type('+91 90000 22222')
		await page.keyboard.press('Enter')
		await expect(page.getByRole('button', { name: 'Call', exact: true })).toBeVisible()
	})

	test("the list's Create opens ContactModal, which saves the email", async ({ page, request }) => {
		await page.goto('/crm/contacts/view/list')
		await page.getByRole('banner').getByRole('button', { name: 'Create' }).click()
		const dialog = page.getByRole('dialog')
		await expect(dialog.getByRole('heading', { name: 'New Contact' })).toBeVisible()
		await dialog.getByRole('textbox', { name: /^First Name/ }).fill(`E2E New ${id} List`)
		await dialog.getByLabel('Email Address', { exact: true }).fill(`e2e-new-${id}@example.com`)
		await dialog.getByRole('button', { name: 'Create', exact: true }).click()
		// a contact's insert runs its hooks (search index, sync) and can be slow
		await expect(page).toHaveURL(/\/crm\/contacts\/[^/]+$/, { timeout: 30000 })
		const name = decodeURIComponent(page.url().split('/').pop() || '')
		expect((await getDoc<{ email_id: string }>(request, 'Contact', name)).email_id).toBe(`e2e-new-${id}@example.com`)
	})

	test("an organization's New Contact links it and stays on the organization", async ({ page }) => {
		const url = `/crm/organizations/${encodeURIComponent(organization)}`
		await page.goto(url)
		const contacts = page.getByRole('region', { name: 'Contacts' })
		await contacts.getByRole('button', { name: 'Add Contact' }).click()
		await page.getByRole('menuitem', { name: 'New Contact' }).click()
		const dialog = page.getByRole('dialog')
		await expect(dialog.getByRole('heading', { name: 'New Contact' })).toBeVisible()
		await expect(dialog.getByLabel('Company Name', { exact: true })).toHaveValue(organization)
		await dialog.getByRole('textbox', { name: /^First Name/ }).fill(`E2E New ${id} Org`)
		await dialog.getByRole('button', { name: 'Create', exact: true }).click()
		await expect(contacts.getByText(`E2E New ${id} Org`)).toBeVisible()
		await expect(page).toHaveURL(url)
	})

	test('setting the primary email updates the contact', async ({ page, request }) => {
		await page.goto(path())
		const field = page.locator('[data-label="Email Address"]')
		await field.locator('[data-fieldname]').click()
		await page.getByText(otherEmail, { exact: true }).click()
		await expect
			.poll(async () => (await getDoc<{ email_id: string }>(request, 'Contact', contact)).email_id)
			.toBe(otherEmail)
		await expect(field.getByText(otherEmail, { exact: true })).toBeVisible()
	})

	test('phone: the generic record page with Call, the deals and New Deal', async ({ page }) => {
		await setCalling(page, true)
		await page.setViewportSize(PHONE)
		await page.goto(path())
		await expect(page.getByRole('link', { name: 'Contacts' })).toBeVisible()
		const bar = page.getByRole('navigation', { name: 'Quick actions' })
		await expect(bar.getByRole('button', { name: 'Call' })).toBeVisible()
		await expect(page.getByRole('tab', { name: /^Deals/ })).toHaveAttribute('aria-selected', 'true')
		await expect(page.getByRole('tabpanel').getByRole('link')).toHaveCount(1)
		await expect(page.getByRole('button', { name: 'New Deal' })).toBeVisible()
	})

	test('phone: Details opens the email and mobile no values in a sheet', async ({ page }) => {
		await page.setViewportSize(PHONE)
		await page.goto(path())
		await page.getByRole('navigation', { name: 'Quick actions' }).getByRole('button', { name: 'Details' }).click()
		const details = page.getByRole('dialog', { name: 'Details' })
		await details.locator('[data-fieldname="mobile_no"]').click()
		const sheet = page.getByRole('dialog', { name: 'Mobile Number' })
		await expect(sheet.getByText('+91 90000 11111')).toBeVisible()
		await expect(sheet.getByRole('button', { name: 'Create New' })).toBeVisible()
	})
})
