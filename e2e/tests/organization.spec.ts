import { test, expect, APIRequestContext, Page } from '@playwright/test'
import { callMethod, createDoc, deleteDoc, getDoc, uniqueSuffix } from '../helpers'

const VIEWS = 'crm.fcrm.doctype.crm_view_settings.crm_view_settings'
const LANDING = 'crm.api.home'
const PHONE = { width: 390, height: 844 }

/**
 * CRM Organization on the generic pages (frappe/crm#3673): its old URLs,
 * saved views, default view, landing page, Deal links and old setupForm
 * script keep working, and its own extensions are on the record page.
 */
test.describe.serial('CRM Organization on the generic pages', () => {
	const id = uniqueSuffix()
	let organization = `E2E Org ${id}`
	let deal: string
	let contact: string
	let looseContact: string
	let elsewhereContact: string
	let phoneContact: string
	const otherOrganization = `E2E Other Org ${id}`
	let view: string
	const script = `E2E Organization ${id}`

	test.beforeAll(async ({ request }) => {
		await createDoc(request, 'CRM Organization', {
			organization_name: organization,
			website: `https://www.e2e-${id}.example.com`,
		})
		deal = (await createDoc<{ name: string }>(request, 'CRM Deal', { organization, email: `e2e-${id}@example.com` })).name
		contact = (
			await createDoc<{ name: string }>(request, 'Contact', {
				first_name: `E2E Contact ${id}`,
				company_name: organization,
			})
		).name
		looseContact = (await createDoc<{ name: string }>(request, 'Contact', { first_name: `E2E Loose ${id}` })).name
		phoneContact = (await createDoc<{ name: string }>(request, 'Contact', { first_name: `E2E Phone ${id}` })).name
		await createDoc(request, 'CRM Organization', { organization_name: otherOrganization })
		elsewhereContact = (
			await createDoc<{ name: string }>(request, 'Contact', {
				first_name: `E2E Elsewhere ${id}`,
				company_name: otherOrganization,
			})
		).name
		// as the old Organizations page saved it, with its route name
		view = String(
			(
				await callMethod<{ name: string }>(request, `${VIEWS}.create`, {
					view: {
						label: `E2E Orgs ${id}`,
						doctype: 'CRM Organization',
						type: 'list',
						route_name: 'Organizations',
						filters: { organization_name: organization },
					},
				})
			).name,
		)
		await createDoc(request, 'CRM Form Script', {
			name: script,
			dt: 'CRM Organization',
			view: 'Form',
			enabled: 1,
			script: `function setupForm({ doc }) { return { actions: [{ label: 'Old script button', onClick: () => {} }] } }`,
		})
	})

	test.afterAll(async ({ request }) => {
		await callMethod(request, `${LANDING}.set_landing_page`, { page: 'Home' })
		const remove = async (doctype: string, name?: string) => {
			if (name) await deleteDoc(request, doctype, name).catch(() => {})
		}
		await remove('CRM Form Script', script)
		await remove('CRM View Settings', view)
		await remove('CRM Deal', deal)
		await remove('Contact', contact)
		await remove('Contact', looseContact)
		await remove('Contact', phoneContact)
		await remove('Contact', elsewhereContact)
		await remove('CRM Organization', organization)
		await remove('CRM Organization', otherOrganization)
	})

	async function expectList(page: Page) {
		await expect(page.getByRole('banner').getByRole('link', { name: 'Organizations' })).toBeVisible()
	}

	test('old list URLs open the generic list page', async ({ page }) => {
		await page.goto('/crm/organizations')
		await expect(page).toHaveURL(/\/crm\/organizations\/view\/\w+/)
		await expectList(page)

		// the generic URL of the doctype redirects to its old one
		await page.goto('/crm/crm-organization')
		await expect(page).toHaveURL(/\/crm\/organizations\/view\/\w+/)
		await page.goto(`/crm/app/crm-organization/${encodeURIComponent(organization)}`)
		await expect(page).toHaveURL(`/crm/organizations/${encodeURIComponent(organization)}`)
	})

	test('a saved view from the old page opens, as the default and as the landing page', async ({
		page,
		request,
	}) => {
		await page.goto(`/crm/organizations/view/list?view=${view}`)
		await expect(page.getByRole('banner').getByText(`E2E Orgs ${id}`)).toBeVisible()
		const row = page.getByRole('row').filter({ hasText: organization })
		await expect(row).toBeVisible()
		// the website cell shows the host only
		await expect(row.getByText(`e2e-${id}.example.com`, { exact: true })).toBeVisible()

		await callMethod(request, `${VIEWS}.set_as_default`, { name: view, doctype: 'CRM Organization' })
		await page.goto('/crm/organizations')
		await expect(page).toHaveURL(new RegExp(`/crm/organizations/view/list\\?view=${view}$`))

		await callMethod(request, `${LANDING}.set_landing_page`, { page: 'Organizations' })
		await page.goto('/crm')
		await expect(page).toHaveURL(new RegExp(`/crm/organizations/view/list\\?view=${view}$`))
	})

	test('a Deal links to the organization on the generic record page', async ({ page }) => {
		await page.goto(`/crm/deals/${deal}`)
		await page.getByRole('link', { name: `Open ${organization}` }).first().click()
		await expect(page).toHaveURL(`/crm/organizations/${encodeURIComponent(organization)}`)
		await expect(page.getByRole('tab', { name: /^Deals/ })).toHaveAttribute('aria-selected', 'true')
	})

	test('the record page has the Organization extensions and the old script button', async ({ page }) => {
		await page.goto(`/crm/organizations/${encodeURIComponent(organization)}`)
		await expect(page.getByRole('tab', { name: /^Deals/ })).toHaveAttribute('aria-selected', 'true')
		const tabs = page.getByRole('tab')
		await expect(tabs.nth(1)).toHaveText(/^Contacts/)
		await expect(page.getByRole('tab', { name: /^Connections/ })).toHaveCount(0)
		// the Deals tab lists the deal by its columns, the first being its organization
		await expect(page.getByRole('tabpanel').getByRole('row').filter({ hasText: organization })).toHaveCount(1)

		// the header's actions follow the open tab
		const header = page.getByRole('banner')
		await expect(header.getByRole('button', { name: 'Enrich' })).toBeVisible()
		await expect(header.getByRole('button', { name: 'New Deal' })).toBeVisible()
		await expect(header.getByRole('button', { name: 'Add Contact' })).toHaveCount(0)
		await expect(header.getByRole('button', { name: 'Old script button' })).toBeVisible()

		await page.getByRole('tab', { name: /^Contacts/ }).click()
		await expect(page.getByRole('tabpanel').getByText(`E2E Contact ${id}`)).toBeVisible()
		await expect(header.getByRole('button', { name: 'New Deal' })).toHaveCount(0)
		await expect(header.getByRole('button', { name: 'Add Contact' })).toBeVisible()
	})

	test('Add Contact links a contact that exists', async ({ page }) => {
		await page.goto(`/crm/organizations/${encodeURIComponent(organization)}`)
		await page.getByRole('tab', { name: /^Contacts/ }).click()
		await page.getByRole('banner').getByRole('button', { name: 'Add Contact' }).click()
		await page.getByRole('menuitem', { name: 'Add existing Contact' }).click()

		const dialog = page.getByRole('dialog')
		await dialog.getByRole('button', { name: /Search Contact/ }).click()
		// the picker's search box is the last one on the page; the panel's Link fields have their own
		await page.getByPlaceholder('Search', { exact: true }).last().fill(`E2E Loose ${id}`)
		await page.getByRole('option', { name: new RegExp(`E2E Loose ${id}`) }).click()
		await dialog.getByRole('button', { name: 'Add', exact: true }).click()

		await expect(page.getByRole('tabpanel').getByText(`E2E Loose ${id}`)).toBeVisible()
		await expect(page.getByRole('tab', { name: /^Contacts/ })).toHaveText(/2/)
	})

	test('Add existing warns before it moves a contact from another organization', async ({ page }) => {
		await page.goto(`/crm/organizations/${encodeURIComponent(organization)}`)
		await page.getByRole('tab', { name: /^Contacts/ }).click()
		await page.getByRole('banner').getByRole('button', { name: 'Add Contact' }).click()
		await page.getByRole('menuitem', { name: 'Add existing Contact' }).click()

		const dialog = page.getByRole('dialog')
		await dialog.getByRole('button', { name: /Search Contact/ }).click()
		await page.getByPlaceholder('Search', { exact: true }).last().fill(`E2E Elsewhere ${id}`)
		await page.getByRole('option', { name: new RegExp(`E2E Elsewhere ${id}`) }).click()

		await expect(dialog.getByText(`is linked to ${otherOrganization}`)).toBeVisible()
		await dialog.getByRole('button', { name: 'Move here' }).click()
		await expect(page.getByRole('tabpanel').getByText(`E2E Elsewhere ${id}`)).toBeVisible()
	})

	test('phone: opens on the generic record page with Enrich and the linked lists', async ({ page }) => {
		await page.setViewportSize(PHONE)
		await page.goto(`/crm/organizations/${encodeURIComponent(organization)}`)
		await expect(page.getByRole('link', { name: 'Organizations' })).toBeVisible()
		await expect(page.getByRole('navigation', { name: 'Quick actions' })).toBeVisible()
		await expect(page.getByRole('tab', { name: /^Deals/ })).toHaveAttribute('aria-selected', 'true')
		// header components draw under the record's title on a phone
		await expect(page.getByRole('button', { name: 'Enrich' })).toBeVisible()
		// a deal is titled by the organization, so its phone row is titled by its name
		await expect(page.getByRole('tabpanel').getByRole('link', { name: new RegExp(deal) })).toHaveCount(1)
		await expect(page.getByRole('button', { name: 'New Deal' })).toBeVisible()

		await page.getByRole('tab', { name: /^Contacts/ }).click()
		await expect(page.getByRole('tabpanel').getByRole('link', { name: `E2E Contact ${id}` })).toBeVisible()
		await expect(page.getByRole('button', { name: 'Add Contact' })).toBeVisible()
	})

	test('phone: Add Contact links a contact that exists, from a sheet', async ({ page }) => {
		await page.setViewportSize(PHONE)
		await page.goto(`/crm/organizations/${encodeURIComponent(organization)}`)
		await page.getByRole('tab', { name: /^Contacts/ }).click()
		await page.getByRole('button', { name: 'Add Contact' }).click()
		await page.getByRole('button', { name: 'Add existing Contact' }).click()

		const sheet = page.getByRole('dialog', { name: 'Add existing Contact' })
		await sheet.getByRole('button', { name: /Search Contact/ }).click()
		await page.getByLabel('Search', { exact: true }).last().fill(`E2E Phone ${id}`)
		await page.getByRole('button', { name: new RegExp(`E2E Phone ${id}`) }).last().click()
		await sheet.getByRole('button', { name: 'Add', exact: true }).click()

		await expect(page.getByRole('tabpanel').getByRole('link', { name: `E2E Phone ${id}` })).toBeVisible()
	})

	test('phone: Details reaches the address dialog', async ({ page }) => {
		await page.setViewportSize(PHONE)
		await page.goto(`/crm/organizations/${encodeURIComponent(organization)}`)
		await page.getByRole('navigation', { name: 'Quick actions' }).getByRole('button', { name: 'Details' }).click()
		await page.getByRole('button', { name: /Add Address/ }).click()
		await page.getByRole('button', { name: /Create New/ }).click()
		await expect(page.getByRole('dialog', { name: 'Create Address' })).toBeVisible()
	})

	test('editing the organization name renames the record', async ({ page, request }) => {
		await page.goto(`/crm/organizations/${encodeURIComponent(organization)}`)
		await page.waitForLoadState('networkidle')
		const renamed = `${organization} Renamed`
		const field = page.getByPlaceholder('Add Organization Name...')
		await field.fill(renamed)
		await field.blur()

		await expect(page).toHaveURL(`/crm/organizations/${encodeURIComponent(renamed)}`)
		organization = renamed
		expect((await getDoc<{ organization: string }>(request, 'CRM Deal', deal)).organization).toBe(renamed)
	})

	test('phone: editing the organization name in Details renames the record', async ({ page }) => {
		await page.setViewportSize(PHONE)
		await page.goto(`/crm/organizations/${encodeURIComponent(organization)}`)
		await page.getByRole('navigation', { name: 'Quick actions' }).getByRole('button', { name: 'Details' }).click()
		const renamed = `${organization} Phone`
		const field = page.getByRole('dialog').getByPlaceholder('Add Organization Name...')
		await field.fill(renamed)
		await field.blur()

		await expect(page).toHaveURL(`/crm/organizations/${encodeURIComponent(renamed)}`)
		organization = renamed
	})
})
