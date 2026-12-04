import { test, expect } from '@playwright/test'
import { SplitViewPage } from '../pages'
import {
	callMethod,
	cleanupE2ERecords,
	createDoc,
	deleteDoc,
	getList,
	seedLead,
	uniqueSuffix,
} from '../helpers'

const CREATE_DEAL = 'crm.fcrm.doctype.crm_deal.crm_deal.create_deal'

test.describe('Split view', () => {
	// newest first: the rail sorts by last modified, so `third` is its top row
	let first: Awaited<ReturnType<typeof seedLead>>
	let second: Awaited<ReturnType<typeof seedLead>>
	let third: Awaited<ReturnType<typeof seedLead>>
	const dealOrganization = `E2E Org ${uniqueSuffix()}`
	const dealEmail = `e2e-deal-${uniqueSuffix()}@example.com`
	const contactNames = [1, 2].map((n) => `E2E Split ${n} ${uniqueSuffix()}`)
	const todoText = `E2E split todo ${uniqueSuffix()}`
	const created: { doctype: string; name: string }[] = []

	test.beforeAll(async ({ request }) => {
		first = await seedLead(request)
		second = await seedLead(request)
		third = await seedLead(request)
		await callMethod(request, CREATE_DEAL, {
			doc: {
				first_name: 'E2E Deal',
				email: dealEmail,
				organization_name: dealOrganization,
			},
		})
		for (const first_name of contactNames) {
			const contact = await createDoc<{ name: string }>(request, 'Contact', {
				first_name,
			})
			created.push({ doctype: 'Contact', name: contact.name })
		}
		const todo = await createDoc<{ name: string }>(request, 'ToDo', {
			description: todoText,
		})
		created.push({ doctype: 'ToDo', name: todo.name })
	})

	test.afterAll(async ({ request }) => {
		await cleanupE2ERecords(request)
		for (const { doctype, name } of created) {
			await deleteDoc(request, doctype, name).catch(() => {})
		}
		const contacts = await getList<{ name: string }>(request, 'Contact', {
			fields: ['name'],
			filters: { email_id: dealEmail },
		})
		for (const contact of contacts) {
			await deleteDoc(request, 'Contact', contact.name).catch(() => {})
		}
		await deleteDoc(request, 'CRM Organization', dealOrganization).catch(
			() => {},
		)
	})

	test('opens leads beside the list without reloading it', async ({ page }) => {
		const split = new SplitViewPage(page, 'leads')

		await page.goto('/crm/leads/view/list')
		await split.switchFrom('List')

		await expect(split.emptyPane).toBeVisible()
		await expect(split.row(third.first_name)).toBeVisible()
		const rowCount = await split.rows.count()
		const fetches = split.listFetches

		await split.row(second.first_name).click()
		await expect(split.paneTitle).toHaveText(second.first_name)
		await expect(split.openRow).toContainText(second.first_name)
		// the record page's side panel holds the record id; the pane has none
		await expect(page.getByText(second.name, { exact: true })).toHaveCount(0)

		// another row keeps the tab the reader is on
		await split.openTab('Data')
		await split.row(first.first_name).click()
		await expect(split.paneTitle).toHaveText(first.first_name)
		await expect(split.selectedTab).toHaveText('Data')

		// the arrows move through the rail
		await split.row(third.first_name).click()
		await expect(split.paneTitle).toHaveText(third.first_name)
		await split.openRow.focus()
		await page.keyboard.press('ArrowDown')
		await expect(split.paneTitle).toHaveText(second.first_name)
		await page.keyboard.press('ArrowUp')
		await expect(split.paneTitle).toHaveText(third.first_name)

		expect(split.listFetches).toBe(fetches)
		expect(await split.rows.count()).toBe(rowCount)

		await split.openFullPage()
		await expect(page).toHaveURL(
			new RegExp(`/crm/leads/${encodeURIComponent(third.name)}\\?`),
		)
		await expect(page.getByText(third.name, { exact: true })).toBeVisible()
	})

	test('opens a deal beside the deals list', async ({ page }) => {
		const split = new SplitViewPage(page, 'deals')

		await split.goto()
		await expect(split.emptyPane).toBeVisible()

		await split.row(dealOrganization).click()
		await expect(split.paneTitle).toHaveText(dealOrganization)
		await expect(split.openRow).toContainText(dealOrganization)
		await expect(
			split.paneHeader.getByRole('button', { name: 'Convert to Deal' }),
		).toHaveCount(0)
	})

	test('opens a contact beside the contacts list', async ({ page }) => {
		const split = new SplitViewPage(page, 'contacts')
		const [one, two] = contactNames

		await split.goto()
		await expect(split.emptyPane).toBeVisible()

		await split.row(two).click()
		await expect(split.paneTitle).toHaveText(two)
		await expect(split.openRow).toContainText(two)
		// the record page's side panel repeats the record's name; the pane has none
		await expect(split.pane.getByText(two, { exact: true })).toHaveCount(0)

		// another row keeps the tab the reader is on
		await split.openTab('Details')
		await split.row(one).click()
		await expect(split.paneTitle).toHaveText(one)
		await expect(split.selectedTab).toHaveText('Details')

		await split.openFullPage()
		await expect(page).toHaveURL(
			new RegExp(`/crm/contacts/${encodeURIComponent(one)}\\?`),
		)
		// the page leads back to the split view with the contact still open
		await page.getByRole('link', { name: 'Split', exact: true }).click()
		await expect(split.paneTitle).toHaveText(one)
	})

	test('opens a record of any doctype beside its list', async ({ page }) => {
		const split = new SplitViewPage(page, 'todo')

		await split.goto()
		await expect(split.emptyPane).toBeVisible()
		const fetches = split.listFetches

		await split.row(todoText).click()
		await expect(split.paneTitle).toContainText(todoText)
		// the record opens without reloading the rail or loading a linked list
		expect(split.listFetches).toBe(fetches)
		await expect(split.openRow).toContainText(todoText)
		await expect(split.paneHeader.getByLabel('Open full page')).toBeVisible()
		await expect(
			split.paneHeader.getByRole('button', { name: 'Save' }),
		).toBeVisible()
	})
})
