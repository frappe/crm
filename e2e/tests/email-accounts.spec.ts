import { test, expect } from '@playwright/test'

// Settings > Email Accounts is the framework's shared panel, the one Helpdesk uses
test.describe('Email Accounts settings', () => {
	test('offers Custom email with its server settings', async ({ page }) => {
		await page.goto('/crm/leads#settings/email-accounts')
		const settings = page.getByRole('dialog')
		await expect(settings.getByText('Email Accounts', { exact: true }).first()).toBeVisible()

		await settings.getByRole('button', { name: 'New' }).click()
		await expect(settings.getByText('Gmail', { exact: true })).toBeVisible()
		await settings.getByText('Custom email', { exact: true }).click()

		await expect(settings.getByText('Incoming server (IMAP)')).toBeVisible()
		await expect(settings.getByText('Outgoing server (SMTP)')).toBeVisible()
		await expect(settings.getByPlaceholder('imap.example.com')).toBeVisible()
		await expect(settings.getByPlaceholder('smtp.example.com')).toBeVisible()
	})

	test('opens itself after a provider sign-in and shows the result', async ({ page }) => {
		await page.goto('/crm/leads?email_oauth=cancelled&email_oauth_provider=google')
		const settings = page.getByRole('dialog')

		await expect(page).toHaveURL(/#settings\/email-accounts$/)
		await expect(settings.getByText("Couldn't connect the mailbox")).toBeVisible()
		await expect(page).not.toHaveURL(/email_oauth/)

		// moving to another settings page does not bring the result back
		await settings.getByText('Templates', { exact: true }).click()
		await expect(page).toHaveURL(/#settings\/email-templates$/)
		await expect(page).not.toHaveURL(/email_oauth/)
	})
})
