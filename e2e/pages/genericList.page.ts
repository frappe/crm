import { Locator, Page, expect } from '@playwright/test'
import { RuntimeDoctype } from '../helpers/doctype'

/**
 * The generic list page (/crm/<slug>/view/<type>) of a doctype with no
 * page of its own: List, Group by and Kanban, Quick Entry and saved views.
 */
export class GenericListPage {
	constructor(
		private page: Page,
		private doctype: RuntimeDoctype,
	) {}

	async goto(viewType = 'list', query: Record<string, string> = {}) {
		const search = new URLSearchParams(query).toString()
		await this.page.goto(
			`/crm/${this.doctype.slug}/view/${viewType}${search ? `?${search}` : ''}`,
		)
		await expect(this.header.getByRole('link', { name: this.doctype.name })).toBeVisible()
	}

	get header(): Locator {
		return this.page.getByRole('banner')
	}

	columnHeaders(): Locator {
		return this.page.getByRole('columnheader')
	}

	row(text: string): Locator {
		return this.page.getByRole('row').filter({ hasText: text })
	}

	/** A kanban column, found by its heading text, with the cards under it. */
	kanbanColumn(status: string): Locator {
		return this.page
			.locator('div')
			.filter({ has: this.page.getByText(status, { exact: true }) })
			.filter({ has: this.page.getByRole('link') })
			.last()
	}

	/** Create a record through the Quick Entry dialog; resolves on its record page. */
	async create(values: { title: string; city?: string }) {
		await this.header.getByRole('button', { name: 'Create', exact: true }).click()
		const dialog = this.page.getByRole('dialog')
		await expect(
			dialog.getByRole('heading', { name: `New ${this.doctype.name}` }),
		).toBeVisible()
		await dialog.getByRole('textbox', { name: 'Title' }).fill(values.title)
		if (values.city) await dialog.getByRole('textbox', { name: 'City' }).fill(values.city)
		await dialog.getByRole('button', { name: 'Create', exact: true }).click()
		await this.page.waitForURL(new RegExp(`/crm/${this.doctype.slug}/[^/?]+(\\?|$)`))
	}

	/** Save the current view (with its filters) as a new saved view. */
	async createView(label: string) {
		await this.openViewMenu()
		await this.page.getByRole('menuitem', { name: 'Create View' }).click()
		const dialog = this.page.getByRole('dialog')
		await dialog.getByPlaceholder('My Open Deals').fill(label)
		await dialog.getByRole('button', { name: 'Create', exact: true }).click()
		await expect(dialog).toBeHidden()
		await expect(this.header.getByRole('button', { name: label })).toBeVisible()
	}

	/** Pin a saved view through its actions menu in the view dropdown. */
	async pinView(label: string) {
		await this.openViewMenu()
		const item = this.page.getByRole('menuitem', { name: label })
		await item.hover()
		await item.getByRole('button').click()
		await this.page.getByRole('menuitem', { name: 'Pin View' }).click()
	}

	async openViewMenu() {
		// the view crumb is the banner's first button with a menu; More Options comes after it
		await this.header.locator('button[aria-haspopup="menu"]').first().click()
	}
}
