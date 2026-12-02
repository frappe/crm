import { Locator, Page, expect } from '@playwright/test'

// the rail's rows: Leads and Deals, then the generic lists
const LIST_METHODS = ['crm.api.doc.get_data', 'crm.api.list_view.get_list_view']

/**
 * A list's split view (/crm/leads/view/split, /crm/todo/view/split): the rail
 * of records and the pane that draws the open one. `list` is the list's path.
 */
export class SplitViewPage {
	/** How many times the rail's rows were fetched. */
	listFetches = 0

	constructor(
		private page: Page,
		private list: string,
	) {
		page.on('request', (request) => {
			if (LIST_METHODS.some((method) => request.url().includes(method))) {
				this.listFetches++
			}
		})
	}

	async goto() {
		await this.page.goto(`/crm/${this.list}/view/split`)
		await this.page.waitForLoadState('networkidle')
	}

	/** Pick Split in the breadcrumb's view menu, from any other view. */
	async switchFrom(viewLabel: string) {
		await this.page
			.getByRole('button', { name: new RegExp(`^${viewLabel}`) })
			.first()
			.click()
		await this.page.getByRole('menuitem', { name: 'Split' }).click()
		await expect(this.page).toHaveURL(new RegExp(`/${this.list}/view/split`))
	}

	get rows(): Locator {
		return this.page.locator(`nav a[href*="/${this.list}/view/split/"]`)
	}

	row(text: string): Locator {
		return this.rows.filter({ hasText: text }).first()
	}

	get openRow(): Locator {
		return this.page.locator(
			`nav a[href*="/${this.list}/view/split/"][aria-current="page"]`,
		)
	}

	get paneHeader(): Locator {
		return this.page.locator('#split-pane-header')
	}

	get paneTitle(): Locator {
		return this.paneHeader.getByRole('heading')
	}

	get emptyPane(): Locator {
		return this.page.getByText(/^Select an? \w+ to open it here$/)
	}

	/** The open record's page, under the pane's header. */
	get pane(): Locator {
		return this.page.locator('section.split-record-surface')
	}

	get selectedTab(): Locator {
		// a Details tab may hold a tab bar of its own, after the record's
		return this.page.locator('[role="tab"][aria-selected="true"]').first()
	}

	async openTab(name: string) {
		await this.page.getByRole('tab', { name }).click()
		await expect(this.selectedTab).toHaveText(name)
	}

	async openFullPage() {
		await this.paneHeader.getByLabel('Open full page').click()
	}
}
