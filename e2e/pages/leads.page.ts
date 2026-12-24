import { Locator, Page, expect } from '@playwright/test'
import { LeadData } from '../helpers/crm'

/**
 * Leads list view (/crm/leads) and the "Create Lead" modal.
 *
 * Fields render via FieldLayout, each named by its label, so we drive them
 * by label scoped to the dialog. A mandatory field's label ends with " *".
 */
export class LeadsPage {
	constructor(private page: Page) {}

	async goto() {
		await this.page.goto('/crm/leads')
		await this.page.waitForLoadState('networkidle')
	}

	async openCreateModal() {
		// The empty list state has its own Create button, so use the header one
		await this.page
			.locator('#app-header')
			.getByRole('button', { name: 'Create', exact: true })
			.click()
		await expect(
			this.page.getByRole('heading', { name: 'Create Lead' }),
		).toBeVisible()
	}

	/** Fill the mandatory text fields and submit; resolves once the modal closes. */
	async createLead(data: LeadData) {
		const dialog = this.page.getByRole('dialog')
		await dialog.getByRole('textbox', { name: /^First Name/ }).fill(data.first_name)
		if (data.last_name)
			await dialog.getByLabel('Last Name', { exact: true }).fill(data.last_name)
		if (data.email)
			await dialog.getByLabel('Email', { exact: true }).fill(data.email)

		await dialog.getByRole('button', { name: 'Create', exact: true }).click()
		await expect(
			this.page.getByRole('heading', { name: 'Create Lead' }),
		).toBeHidden()
	}

	/** A list row matching the given text (e.g. the lead's name/email). */
	row(text: string): Locator {
		return this.page.getByRole('link').filter({ hasText: text }).first()
	}
}
