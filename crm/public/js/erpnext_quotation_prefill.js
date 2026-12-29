frappe.ui.form.on('Quotation', {
	refresh(frm) {
		set_deal_contact_query(frm)
		restore_deal_contact(frm)
		const field = frm.get_field('crm_deal')
		if (!field) return
		// Render as a link only works for read only display an editable data
		field.df.read_only = 1
		field.df.formatter = (value) =>
			value
				? `<a href="${window.location.origin}/crm/deals/${encodeURIComponent(value)}" target="_blank" rel="noopener">${frappe.utils.escape_html(value)}</a>`
				: value
		field.refresh()
	},
	contact_person(frm) {
		// a contact picked by the user replaces the one sent from the deal
		if (frm.updating_party_details || frm.doc.contact_person === frm.crm_deal_contact) return
		frm.crm_deal_contact = null
	},
	onload(frm) {
		// one form object serves every quotation, so drop the last one's contact
		frm.crm_deal_contact = null
		const crm_deal = frm.doc.crm_deal || frappe.route_options?.crm_deal
		if (!crm_deal) return
		if (frm.is_new()) frm.crm_deal_contact = frm.doc.contact_person
		if ((frm.doc.items || []).some((i) => i.item_code)) return

		frappe.call({
			method: 'crm.fcrm.doctype.erpnext_crm_settings.erpnext_crm_settings.prefill_quotation_items',
			args: { crm_deal },
			callback: async (r) => {
				if (!r.message || !r.message.length) return
				if (!frm.doc.price_list_currency && frm.doc.currency) {
					await frm.set_value('price_list_currency', frm.doc.currency)
				}
				frm.clear_table('items')
				const rows = []
				for (const item of r.message) {
					// qty goes in with the row: its change handler would fetch the price list again
					const row = frm.add_child('items', { qty: item.qty })
					await frappe.model.set_value(row.doctype, row.name, 'item_code', item.item_code)
					await frappe.after_ajax()
					rows.push({ doctype: row.doctype, name: row.name, item })
				}
				// ERPNext prices the rows from its price list in the background, so
				// the deal's prices go in last or they are overwritten
				await wait_until_idle()
				for (const { doctype, name, item } of rows) {
					if (!locals[doctype]?.[name]) continue
					// price_list_rate must be set before discount_percentage: ERPNext
					// resets the discount to 0 when price_list_rate is falsy.
					// A product without a price in the deal keeps ERPNext's.
					if (item.price_list_rate) {
						await frappe.model.set_value(doctype, name, 'price_list_rate', item.price_list_rate)
					}
					await frappe.model.set_value(doctype, name, 'discount_percentage', item.discount_percentage)
				}
				frm.refresh_field('items')
			},
		})
	},
});

// Resolves once no request has run for 300 ms, or after 10 s.
async function wait_until_idle() {
	let idle = 0
	for (let tick = 0; tick < 100 && idle < 3; tick++) {
		await frappe.timeout(0.1)
		idle = frappe.request.ajax_count ? 0 : idle + 1
	}
}

function get_deal_party(frm) {
	return frm.doc.quotation_to === 'CRM Deal' ? frm.doc.party_name : null
}

// ERPNext's party details clear or replace the contact sent from the deal
function restore_deal_contact(frm) {
	const contact = frm.crm_deal_contact
	if (!contact || !frm.is_new() || frm.doc.contact_person === contact) return
	if (get_deal_party(frm) === frm.doc.crm_deal) frm.set_value('contact_person', contact)
}

// ERPNext finds a party's contacts by their links, but a deal keeps its contacts in its own table
function set_deal_contact_query(frm) {
	const deal = get_deal_party(frm)
	if (!deal || frm.doc.docstatus !== 0) return
	load_deal_contacts(frm, deal)
	frm.set_query('contact_person', (doc) => {
		if (!get_deal_party(frm)) return erpnext.queries.contact_query(doc)
		const { party, names } = frm.crm_deal_contacts || {}
		return { filters: { name: ['in', party === doc.party_name ? names : []] } }
	})
}

async function load_deal_contacts(frm, party) {
	const [deal, linked] = await Promise.all([
		frappe.db.get_doc('CRM Deal', party),
		// a contact made from the quotation is only linked to the deal
		frappe.db.get_list('Contact', {
			filters: [
				['Dynamic Link', 'link_doctype', '=', 'CRM Deal'],
				['Dynamic Link', 'link_name', '=', party],
			],
			limit: 100,
		}),
	])
	const names = [...deal.contacts.map((row) => row.contact), ...linked.map((row) => row.name)]
	frm.crm_deal_contacts = { party, names: [...new Set(names)] }
}
