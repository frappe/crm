import { test, expect, APIRequestContext, Page } from '@playwright/test'
import {
	createDoc,
	createRuntimeDoctype,
	createStatusDoctype,
	deleteDoc,
	deleteRuntimeDoctype,
	deleteStatusDoctype,
	getDoc,
	RuntimeDoctype,
} from '../helpers'

const PHONE = { width: 390, height: 844 }
// created in this order, so their position order differs from name order
const STAGES = [
	{ name: 'Proposal', color: 'blue' },
	{ name: 'Won', color: 'green' },
	{ name: 'Lost', color: 'red' },
]

/**
 * A status that links to a doctype with colours (as CRM Lead and CRM Deal's
 * do) gets the generic record page's status picker: the linked records in
 * position order with their colours, on a desktop, on a phone and in the
 * command palette. The scripts' `status` hook runs first and can stop the
 * change, as a Lost status asking for a reason will.
 */
test.describe.serial('Link status on the generic record page', () => {
	let stage: string
	let gadget: RuntimeDoctype
	let script: string | undefined

	async function newGadget(request: APIRequestContext, title: string) {
		return (await createDoc<{ name: string }>(request, gadget.name, { title, status: 'Proposal' })).name
	}

	async function statusOf(request: APIRequestContext, name: string) {
		return (await getDoc<{ status: string }>(request, gadget.name, name)).status
	}

	async function open(page: Page, name: string) {
		await page.goto(`/crm/${gadget.slug}/${encodeURIComponent(name)}`)
		await page.waitForLoadState('networkidle')
	}

	// the header's picker opens a menu; the Details tab's Status field is a button too
	const statusButton = (page: Page, status: string) =>
		page.locator('button[aria-haspopup="menu"]').getByText(status, { exact: true })

	test.beforeAll(async ({ request }) => {
		stage = await createStatusDoctype(request, STAGES)
		gadget = await createRuntimeDoctype(request, [], {
			status: { fieldname: 'status', label: 'Status', fieldtype: 'Link', options: stage, in_list_view: 1 },
		})
		// the hook a Lost reason dialog will use: here it refuses Lost outright
		script = `${gadget.name} Form`
		await createDoc(request, 'CRM Form Script', {
			name: script,
			dt: gadget.name,
			view: 'Form',
			enabled: 1,
			script: `class ${gadget.name.replace(/\s+/g, '')} {
				status() { if (this.value === 'Lost') this.doc.status = this.oldValue }
			}`,
		})
	})

	test.afterAll(async ({ request }) => {
		try {
			if (script) await deleteDoc(request, 'CRM Form Script', script)
			if (gadget) await deleteRuntimeDoctype(request, gadget.name)
		} finally {
			if (stage) await deleteStatusDoctype(request, stage)
		}
	})

	test('the header picker lists the linked statuses in position order and saves one', async ({ page, request }) => {
		const name = await newGadget(request, 'Desk gadget')
		await open(page, name)

		await statusButton(page, 'Proposal').click()
		const options = page.getByRole('menuitem')
		await expect(options).toHaveText(['Proposal', 'Won', 'Lost'])
		// each option carries its status colour's dot
		await expect(options.nth(1).locator('svg.\\!text-green-700')).toBeVisible()

		await options.nth(1).click()
		await expect(statusButton(page, 'Won')).toBeVisible()
		await expect.poll(() => statusOf(request, name)).toBe('Won')
	})

	test("the scripts' status hook can stop the change", async ({ page, request }) => {
		const name = await newGadget(request, 'Refusing gadget')
		await open(page, name)

		await statusButton(page, 'Proposal').click()
		await page.getByRole('menuitem', { name: 'Lost' }).click()
		await expect(statusButton(page, 'Proposal')).toBeVisible()
		await expect(page.getByRole('button', { name: 'Save', exact: true })).toBeDisabled()
		expect(await statusOf(request, name)).toBe('Proposal')
	})

	test('the command palette sets a status by name', async ({ page, request }) => {
		const name = await newGadget(request, 'Palette gadget')
		await open(page, name)

		await page.keyboard.press('ControlOrMeta+k')
		const search = page.getByPlaceholder(/Search records/)
		await search.fill('Set status: won')
		await page.keyboard.press('Enter')
		await expect.poll(() => statusOf(request, name)).toBe('Won')
	})

	test('a phone opens the statuses in a sheet', async ({ page, request }) => {
		const name = await newGadget(request, 'Phone gadget')
		await page.setViewportSize(PHONE)
		await open(page, name)

		// a phone's picker opens a sheet, and its Details tab is a sheet too
		await page.getByRole('button', { name: 'Proposal', exact: true }).click()
		const sheet = page.getByRole('dialog')
		await expect(sheet.getByRole('button', { name: 'Won' })).toBeVisible()
		await sheet.getByRole('button', { name: 'Won' }).click()
		await expect.poll(() => statusOf(request, name)).toBe('Won')
	})
})
