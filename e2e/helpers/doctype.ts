import { APIRequestContext } from '@playwright/test'
import { createDoc, deleteDoc, getList } from './frappe'
import { uniqueSuffix } from './crm'

export const STATUSES = ['Open', 'Won', 'Lost']

export interface RuntimeDoctype {
	name: string
	/** The URL word CRM gives it: desk's slug rule, as in /crm/<slug>. */
	slug: string
}

/**
 * Create a plain custom doctype that CRM has no code for: not single, not a
 * child table. Title is its title field, Status a Select for Group by and
 * Kanban, City and Remarks plain fields for the record page.
 */
export async function createRuntimeDoctype(
	request: APIRequestContext,
): Promise<RuntimeDoctype> {
	const name = `E2E Gadget ${uniqueSuffix().replace('-', ' ')}`
	await createDoc(request, 'DocType', {
		name,
		module: 'FCRM',
		custom: 1,
		autoname: 'hash',
		title_field: 'title',
		show_title_field_in_link: 1,
		fields: [
			{ fieldname: 'title', label: 'Title', fieldtype: 'Data', reqd: 1, in_list_view: 1 },
			{
				fieldname: 'status',
				label: 'Status',
				fieldtype: 'Select',
				options: STATUSES.join('\n'),
				default: 'Open',
				in_list_view: 1,
			},
			{ fieldname: 'city', label: 'City', fieldtype: 'Data', in_list_view: 1, allow_in_quick_entry: 1 },
			{ fieldname: 'remarks', label: 'Remarks', fieldtype: 'Small Text' },
		],
		permissions: [
			{
				role: 'System Manager',
				read: 1,
				write: 1,
				create: 1,
				delete: 1,
				report: 1,
				export: 1,
				share: 1,
			},
		],
	})
	return { name, slug: name.toLowerCase().replace(/ /g, '-') }
}

/** Delete the doctype with its saved views; its records and comments go with its table. */
export async function deleteRuntimeDoctype(
	request: APIRequestContext,
	doctype: string,
): Promise<void> {
	const views = await getList<{ name: string }>(request, 'CRM View Settings', {
		fields: ['name'],
		filters: { dt: doctype },
		limit: 100,
	})
	for (const view of views) {
		await deleteDoc(request, 'CRM View Settings', view.name)
	}
	await deleteDoc(request, 'DocType', doctype)
}

/** A CRM user (Sales User) whose roles have no permission on any runtime doctype. */
export async function createCrmUser(
	request: APIRequestContext,
): Promise<{ email: string; password: string }> {
	const email = `e2e-user-${uniqueSuffix()}@example.com`
	const password = `E2e-${uniqueSuffix()}-Pass!`
	await createDoc(request, 'User', {
		email,
		first_name: 'E2E User',
		new_password: password,
		send_welcome_email: 0,
		roles: [{ role: 'Sales User' }],
	})
	return { email, password }
}
