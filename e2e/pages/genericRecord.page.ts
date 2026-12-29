import { Locator, Page, expect } from '@playwright/test'
import { RuntimeDoctype } from '../helpers/doctype'

/** Open a side panel field, which shows its value until clicked, and return its input. */
export async function openSidePanelField(page: Page, label: string): Promise<Locator> {
	const row = page.locator(`[data-label="${label}"]`)
	await row.locator('[data-fieldname]').click()
	return row.getByRole('textbox')
}

/**
 * The generic record page (/crm/<slug>/<name>): side panel, Details tab,
 * comments and the stale-save banner.
 */
export class GenericRecordPage {
	constructor(
		private page: Page,
		private doctype: RuntimeDoctype,
	) {}

	async goto(name: string) {
		await this.page.goto(`/crm/${this.doctype.slug}/${encodeURIComponent(name)}`)
		await expect(this.page.getByRole('tab', { name: 'Details' })).toBeVisible()
		// the page reloads a cached record on open; typing before that lands is lost
		await this.page.waitForLoadState('networkidle')
	}

	/** Type into a side panel field and leave it, which saves the record. */
	async setSidePanelField(label: string, value: string) {
		const field = await openSidePanelField(this.page, label)
		await field.fill(value)
		await expect(field).toHaveValue(value)
		await field.blur()
	}

	async openTab(name: string) {
		await this.page.getByRole('tab', { name }).click()
	}

	get detailsTab(): Locator {
		return this.page.getByRole('tabpanel', { name: 'Details' })
	}

	detailsField(label: string): Locator {
		return this.detailsTab.getByRole('textbox', { name: label, exact: true })
	}

	/** Details fields mark the record unsaved on change, which fires as the field loses focus. */
	async setDetailsField(label: string, value: string) {
		const field = this.detailsField(label)
		await field.fill(value)
		await field.blur()
	}

	/** Save sits in the page header, beside the status. */
	async saveDetails() {
		await this.page.getByRole('button', { name: 'Save', exact: true }).click()
	}

	async addComment(text: string) {
		await this.page.getByRole('button', { name: 'Comment', exact: true }).click()
		const editor = this.page.locator('[contenteditable="true"]').last()
		await editor.click()
		await editor.fill(text)
		// the label carries a platform shortcut hint, e.g. "Comment (Ctrl ⏎)"
		await this.page.getByRole('button', { name: /^Comment \(.+\)$/ }).click()
	}

	get conflictBanner(): Locator {
		return this.page.getByText('Someone else saved this record after you opened it')
	}
}
