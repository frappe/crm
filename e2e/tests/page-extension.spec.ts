import { test, expect, APIRequestContext, Page } from '@playwright/test'
import { createDoc, createRuntimeDoctype, deleteDoc, deleteRuntimeDoctype, RuntimeDoctype } from '../helpers'

const PHONE = { width: 390, height: 844 }

/**
 * Page extension follow-ups (frappe/crm#3737), at desktop and phone width: a
 * record opens on the tab its script's tabOrder puts first, never on Activity
 * first, and a linkedList tab's Create runs the linked doctype's list script
 * `create` with the link filled in.
 */
test.describe.serial('Page extension scripts', () => {
	let gadget: RuntimeDoctype
	let part: RuntimeDoctype
	let gadgetName: string
	const scripts: string[] = []

	async function addScript(request: APIRequestContext, doctype: RuntimeDoctype, view: string, body: string) {
		const name = `${doctype.name} ${view}`
		const className = doctype.name.replace(/\s+/g, '')
		await createDoc(request, 'CRM Form Script', {
			name,
			dt: doctype.name,
			view,
			enabled: 1,
			script: `class ${className} { ${body} }`,
		})
		scripts.push(name)
	}

	test.beforeAll(async ({ request }) => {
		gadget = await createRuntimeDoctype(request)
		part = await createRuntimeDoctype(request, [
			{ fieldname: 'gadget', label: 'Gadget', fieldtype: 'Link', options: gadget.name },
		])
		gadgetName = (await createDoc<{ name: string }>(request, gadget.name, { title: 'Tabbed gadget' })).name
		// the tabs arrive late, as from a script that awaits a call first
		await addScript(
			request,
			gadget,
			'Form',
			`async onLoad() {
				await new Promise((resolve) => setTimeout(resolve, 1000))
				this.tabs = [{ name: 'Parts', linkedList: { doctype: '${part.name}', fieldname: 'gadget' } }]
				this.tabOrder = ['parts']
			}`,
		)
		await addScript(request, part, 'List', `onLoad() { this.create = (values) => { window.e2eCreated = values } }`)
	})

	test.afterAll(async ({ request }) => {
		try {
			for (const name of scripts) await deleteDoc(request, 'CRM Form Script', name)
			if (part) await deleteRuntimeDoctype(request, part.name)
		} finally {
			if (gadget) await deleteRuntimeDoctype(request, gadget.name)
		}
	})

	// every tab that was ever the selected one, in order, from the first paint
	async function recordSelectedTabs(page: Page) {
		await page.addInitScript(() => {
			const seen: string[] = []
			;(window as any).selectedTabs = seen
			new MutationObserver(() => {
				const label = document.querySelector('[role="tab"][aria-selected="true"]')?.textContent?.trim()
				if (label && seen.at(-1) !== label) seen.push(label)
			}).observe(document, { subtree: true, childList: true, attributes: true })
		})
	}

	async function openGadget(page: Page) {
		await recordSelectedTabs(page)
		await page.goto(`/crm/${gadget.slug}/${encodeURIComponent(gadgetName)}`)
		await expect(page.getByRole('tab', { name: /^Parts/ })).toHaveAttribute('aria-selected', 'true')
		const selected: string[] = await page.evaluate(() => (window as any).selectedTabs)
		expect(selected.every((label) => label.startsWith('Parts'))).toBe(true)
	}

	async function getCreated(page: Page) {
		return page.evaluate(() => (window as any).e2eCreated ?? null)
	}

	test('desktop: opens on the script tab and its New in the header runs the list script', async ({ page }) => {
		await openGadget(page)
		await page.getByRole('banner').getByRole('button', { name: `New ${part.name}` }).click()
		await expect.poll(() => getCreated(page)).toEqual({ gadget: gadgetName })
	})

	test('phone: opens on the script tab and "+ New" runs the list script', async ({ page }) => {
		await page.setViewportSize(PHONE)
		await openGadget(page)
		await page.getByRole('button', { name: `New ${part.name}` }).click()
		await expect.poll(() => getCreated(page)).toEqual({ gadget: gadgetName })
	})
})
