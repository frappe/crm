// Product Details Script on CRM Deal and CRM Lead: product amounts and totals while you edit,
// by the rule the server applies on save (crm_products.py set_amounts and set_product_totals),
// and a product's name and rate filled in when you pick it.
function setAmounts(row) {
  row.amount = (row.qty || 0) * (row.rate || 0)
  row.discount_amount = ((row.discount_percentage || 0) / 100) * row.amount
  row.net_amount = row.amount - row.discount_amount
}

function setTotals(page) {
  const rows = page.rows('products')
  page.doc.total = rows.reduce((sum, row) => sum + (row.amount || 0), 0)
  page.doc.net_total = rows.reduce((sum, row) => sum + (row.net_amount || 0), 0)
}

function setRowAndTotals(page, row) {
  if (row) setAmounts(row)
  setTotals(page)
}

export default {
  fields: {
    products: {
      onRowAdd: setRowAndTotals,
      onRowRemove: (page) => setTotals(page),
    },
    'products.qty': { onChange: setRowAndTotals },
    'products.rate': { onChange: setRowAndTotals },
    'products.discount_percentage': { onChange: setRowAndTotals },
    'products.product_code': {
      async onChange(page, row, productCode) {
        const details = await page.call(
          'crm.fcrm.doctype.crm_products.crm_products.get_product_rate_details',
          {
            product_code: productCode,
            deal: page.doctype === 'CRM Deal' ? page.doc.name : null,
          },
        )
        // a later pick replaced this product while the call ran
        if (!details || !row || row.product_code !== productCode) return
        row.product_name = details.product_name
        row.rate = details.rate ?? 0
        setRowAndTotals(page, row)
      },
    },
  },
}
