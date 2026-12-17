// Task 5 on CRM Deal: expected deal value follows deal value and probability.
function setExpectedValue(page) {
  const { deal_value, probability } = page.doc
  page.doc.expected_deal_value = ((deal_value || 0) * (probability || 0)) / 100
}

export default {
  fields: {
    deal_value: { onChange: setExpectedValue },
    probability: { onChange: setExpectedValue },
  },
}
