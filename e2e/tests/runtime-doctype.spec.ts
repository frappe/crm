import { test, expect, APIRequestContext } from '@playwright/test'
import { GenericListPage, GenericRecordPage } from '../pages'
import {
	createCrmUser,
	createDoc,
	createRuntimeDoctype,
	deleteDoc,
	deleteRuntimeDoctype,
	getDoc,
	getList,
	RuntimeDoctype,
	saveSidePanelLayout,
	STATUSES,
} from '../helpers'

/**
 * A doctype created while the site runs, with no code of its own, opens on
 * CRM's generic list and record pages (map frappe/crm#3631).
 *
 * Not covered here yet: adding the doctype to the sidebar and opening it from
 * there waits on the layered sidebar build (frappe/crm#3659); this test opens
 * the generic routes by URL. Notes and tasks stay Lead and Deal only
 * (frappe/crm#3676), so a runtime doctype has neither.
 */
test.describe.serial('Doctype added at runtime', () => {
	let doctype: RuntimeDoctype
	let userEmail: string | undefined
	const records: Record<string, string> = {}

	async function seed(request: APIRequestContext, title: string, status: string) {
		const doc = await createDoc<{ name: string }>(request, doctype.name, { title, status })
		return doc.name
	}

	test.beforeAll(async ({ request }) => {
		doctype = await createRuntimeDoctype(request)
		await saveSidePanelLayout(request, doctype.name, ['status', 'city'])
		for (const status of STATUSES) {
			records[status] = await seed(request, `${status} gadget`, status)
		}
	})

	test.afterAll(async ({ request }) => {
		try {
			if (userEmail) await deleteDoc(request, 'User', userEmail)
		} finally {
			if (doctype) await deleteRuntimeDoctype(request, doctype.name)
		}
	})

	test('list page shows default columns and creates through Quick Entry', async ({ page, request }) => {
		const list = new GenericListPage(page, doctype)
		await list.goto()

		// title field first, the in_list_view fields, then Last Modified
		await expect(list.columnHeaders().filter({ hasText: /\S/ })).toHaveText([
			'Title',
			'Status',
			'City',
			'Last Modified',
		])
		for (const status of STATUSES) await expect(list.row(`${status} gadget`)).toBeVisible()

		await list.create({ title: 'Quick gadget', city: 'Pune' })
		const name = decodeURIComponent(new URL(page.url()).pathname.split('/').pop()!)
		const doc = await getDoc<{ title: string; city: string; status: string }>(
			request,
			doctype.name,
			name,
		)
		expect(doc).toMatchObject({ title: 'Quick gadget', city: 'Pune', status: 'Open' })
		await deleteDoc(request, doctype.name, name)
	})

	test('Group by and Kanban split on the Select field', async ({ page }) => {
		const list = new GenericListPage(page, doctype)

		await list.goto('group_by')
		await expect(list.header.getByRole('button', { name: 'Group By' })).toBeVisible()
		await expect(page.getByRole('button', { name: 'Group by: Status' })).toBeVisible()
		for (const status of STATUSES) {
			// the title's parts are separate spans: the value, the count
			const label = new RegExp(`^\\s*${status}\\s*\\d`)
			const group = page.getByRole('rowgroup').filter({ hasText: label })
			await expect(group.getByRole('row')).toHaveCount(1)
			await expect(group.getByRole('row')).toContainText(`${status} gadget`)
		}

		await list.goto('kanban')
		await expect(page.getByRole('button', { name: 'Columns by: Status' })).toBeVisible()
		for (const status of STATUSES) {
			const cards = list.kanbanColumn(status).getByRole('link')
			await expect(cards).toHaveCount(1)
			// a card's link is an overlay named by its title
			await expect(cards).toHaveAccessibleName(`${status} gadget`)
		}
	})

	test('a saved view keeps its filter and opens from the pinned views', async ({ page }) => {
		const list = new GenericListPage(page, doctype)
		const label = `Won ${doctype.slug}`

		await list.goto('list', { status: 'Won' })
		await expect(list.row('Won gadget')).toBeVisible()
		await expect(list.row('Open gadget')).toBeHidden()

		await list.createView(label)
		await expect(page).toHaveURL(/[?&]view=/)
		await expect(list.row('Open gadget')).toBeHidden()
		await list.pinView(label)

		// the pinned view is the sidebar entry develop has for a generic doctype
		await list.goto()
		await expect(list.row('Open gadget')).toBeVisible()
		await page.getByRole('navigation').getByRole('link', { name: label }).click()
		await expect(page).toHaveURL(/[?&]view=/)
		await expect(list.row('Won gadget')).toBeVisible()
		await expect(list.row('Open gadget')).toBeHidden()
	})

	test('record page saves the side panel on blur and Details from the header Save', async ({ page, request }) => {
		const record = new GenericRecordPage(page, doctype)
		const name = records.Open
		await record.goto(name)

		await record.setSidePanelField('City', 'Mumbai')
		await expect
			.poll(async () => (await getDoc<{ city: string }>(request, doctype.name, name)).city)
			.toBe('Mumbai')

		await record.openTab('Details')
		await record.setDetailsField('Remarks', 'Saved from Details')
		await record.saveDetails()
		await expect
			.poll(async () => (await getDoc<{ remarks: string }>(request, doctype.name, name)).remarks)
			.toBe('Saved from Details')
	})

	test('opening another record with unsaved edits asks first', async ({ page }) => {
		const record = new GenericRecordPage(page, doctype)
		await record.goto(records.Open)
		await record.setDetailsField('Remarks', 'Not saved yet')

		// the same route with another name, as a Connections row or a Link field opens it
		const other = `/crm/${doctype.slug}/${encodeURIComponent(records.Won)}`
		await page.evaluate((path) => {
			const app = (document.querySelector('#app') as any).__vue_app__
			app.config.globalProperties.$router.push(path)
		}, other)
		const prompt = page.getByRole('dialog').filter({ hasText: 'Discard unsaved changes?' })
		await expect(prompt).toBeVisible()
		await expect(page).toHaveURL(new RegExp(`${encodeURIComponent(records.Open)}$`))

		await prompt.getByRole('button', { name: 'Discard' }).click()
		await expect(page).toHaveURL(new RegExp(`${encodeURIComponent(records.Won)}$`))
	})

	test('record page adds a comment', async ({ page, request }) => {
		const record = new GenericRecordPage(page, doctype)
		const name = records.Won
		const text = `E2E comment ${Date.now()}`
		await record.goto(name)

		await record.addComment(text)
		await expect
			.poll(async () => {
				const rows = await getList(request, 'Comment', {
					fields: ['name'],
					filters: {
						reference_doctype: doctype.name,
						reference_name: name,
						comment_type: 'Comment',
						content: ['like', `%${text}%`],
					},
				})
				return rows.length
			})
			.toBe(1)
		// comments show in Activity: the desktop page has no Comments tab
		await record.openTab('Activity')
		await expect(page.getByRole('tabpanel', { name: 'Activity' }).getByText(text)).toBeVisible()
	})

	test('a save over a newer save shows the stale-save banner', async ({ page, context, request }) => {
		const name = records.Lost
		const mine = new GenericRecordPage(page, doctype)
		await mine.goto(name)
		await mine.openTab('Details')
		await mine.setDetailsField('City', 'Mine')

		// a second tab saves first
		const otherTab = await context.newPage()
		const theirs = new GenericRecordPage(otherTab, doctype)
		await theirs.goto(name)
		await theirs.setSidePanelField('City', 'Theirs')
		await expect
			.poll(async () => (await getDoc<{ city: string }>(request, doctype.name, name)).city)
			.toBe('Theirs')
		await otherTab.close()

		await mine.saveDetails()
		await expect(mine.conflictBanner).toBeVisible()
		expect((await getDoc<{ city: string }>(request, doctype.name, name)).city).toBe('Theirs')

		await page.getByRole('button', { name: 'Reload', exact: true }).click()
		await expect(mine.conflictBanner).toBeHidden()
		await expect(mine.detailsField('City')).toHaveValue('Theirs')
	})

	test('a user without read permission sees Not permitted', async ({ browser, request }) => {
		const user = await createCrmUser(request)
		userEmail = user.email
		// a fresh context, so the test's Administrator session is not reused
		const context = await browser.newContext({ storageState: { cookies: [], origins: [] } })
		try {
			const page = await context.newPage()
			const login = await page.request.post('/api/method/login', {
				form: { usr: user.email, pwd: user.password },
			})
			expect(login.ok()).toBeTruthy()
			await page.addInitScript(() => localStorage.setItem('crm_setup_completed', '1'))

			await page.goto(`/crm/${doctype.slug}`)
			await expect(page.getByText('Not permitted', { exact: true })).toBeVisible()
			await page.goto(`/crm/${doctype.slug}/${records.Open}`)
			await expect(page.getByText('Not permitted', { exact: true })).toBeVisible()
		} finally {
			await context.close()
		}
	})
})
