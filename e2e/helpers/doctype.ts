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
 * Kanban (or `status`, a field that replaces it), City and Remarks plain
 * fields for the record page, then `extraFields`.
 */
export async function createRuntimeDoctype(
	request: APIRequestContext,
	extraFields: Record<string, unknown>[] = [],
	{ status }: { status?: Record<string, unknown> } = {},
): Promise<RuntimeDoctype> {
	const name = `E2E Gadget ${uniqueSuffix().replace('-', ' ')}`
	await createDoc(request, 'DocType', {
		name,
		module: 'Custom',
		custom: 1,
		autoname: 'hash',
		title_field: 'title',
		show_title_field_in_link: 1,
		fields: [
			{ fieldname: 'title', label: 'Title', fieldtype: 'Data', reqd: 1, in_list_view: 1 },
			status ?? {
				fieldname: 'status',
				label: 'Status',
				fieldtype: 'Select',
				options: STATUSES.join('\n'),
				default: 'Open',
				in_list_view: 1,
			},
			{ fieldname: 'city', label: 'City', fieldtype: 'Data', in_list_view: 1, allow_in_quick_entry: 1 },
			{ fieldname: 'remarks', label: 'Remarks', fieldtype: 'Small Text' },
			...extraFields,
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

/**
 * Delete the records (Frappe then drops their comments), the saved views and
 * the doctype. Frappe keeps the doctype's empty table.
 */
export async function deleteRuntimeDoctype(
	request: APIRequestContext,
	doctype: string,
): Promise<void> {
	try {
		await deleteAll(request, doctype)
		await deleteAll(request, 'CRM View Settings', { dt: doctype })
		await deleteAll(request, 'CRM Fields Layout', { dt: doctype })
	} finally {
		await deleteDoc(request, 'DocType', doctype)
	}
}

/** A saved Side Panel layout: the desktop record page shows panel fields only from one. */
export async function saveSidePanelLayout(
	request: APIRequestContext,
	doctype: string,
	fieldnames: string[],
): Promise<void> {
	const section = { label: 'Details', name: 'details_section', opened: true }
	await createDoc(request, 'CRM Fields Layout', {
		dt: doctype,
		type: 'Side Panel',
		layout: JSON.stringify([{ ...section, columns: [{ name: 'details_column', fields: fieldnames }] }]),
	})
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

async function deleteAll(
	request: APIRequestContext,
	doctype: string,
	filters: Record<string, unknown> = {},
): Promise<void> {
	const rows = await getList<{ name: string }>(request, doctype, {
		fields: ['name'],
		filters,
		limit: 500,
	})
	for (const row of rows) await deleteDoc(request, doctype, row.name)
}

/**
 * A status doctype like CRM Deal Status: each status has a colour and a
 * position, and `statuses` ({ name, color }) are created in position order.
 */
export async function createStatusDoctype(
	request: APIRequestContext,
	statuses: { name: string; color: string }[],
): Promise<string> {
	const name = `E2E Stage ${uniqueSuffix().replace('-', ' ')}`
	await createDoc(request, 'DocType', {
		name,
		module: 'Custom',
		custom: 1,
		autoname: 'field:stage_name',
		fields: [
			{ fieldname: 'stage_name', label: 'Stage Name', fieldtype: 'Data', reqd: 1, unique: 1 },
			{ fieldname: 'color', label: 'Color', fieldtype: 'Select', options: 'gray\nblue\ngreen\nred' },
			{ fieldname: 'position', label: 'Position', fieldtype: 'Int' },
		],
		permissions: [{ role: 'System Manager', read: 1, write: 1, create: 1, delete: 1 }],
	})
	for (const [index, status] of statuses.entries()) {
		await createDoc(request, name, { stage_name: status.name, color: status.color, position: index + 1 })
	}
	return name
}

/** Delete a status doctype from createStatusDoctype, its statuses first. */
export async function deleteStatusDoctype(request: APIRequestContext, doctype: string): Promise<void> {
	try {
		await deleteAll(request, doctype)
	} finally {
		await deleteDoc(request, 'DocType', doctype)
	}
}
