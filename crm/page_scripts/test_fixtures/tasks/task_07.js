// Task 7 on CRM Deal: row amount is qty times rate, and the deal total follows the rows.
function setTotal(page) {
  page.doc.total = page.rows('products').reduce((sum, row) => sum + (row.amount || 0), 0)
}

function setAmount(page, row) {
  row.amount = (row.qty || 0) * (row.rate || 0)
  setTotal(page)
}

export default {
  fields: {
    'products.qty': { onChange: setAmount },
    'products.rate': { onChange: setAmount },
    products: {
      onRowAdd: setAmount,
      onRowRemove: (page) => setTotal(page),
    },
  },
}
