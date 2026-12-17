import { call, toast } from 'frappe-ui'
import { computed, reactive, ref } from 'vue'

const MORE_EMAILS_METHOD = 'frappe.desk.form.activity.get_more_email_activities'

/**
 * Paging for the emails another record lends a feed (rows with `from_record`,
 * such as a converted lead's on its deal); Frappe's paging covers only the
 * feed's own. The first page names the records with older emails
 * (`more_emails_from`); each next page reads the next 20 of each through
 * Frappe into the timeline resource, tagged as crm.api.record's
 * get_other_record_rows tags them.
 */
export function createLentEmailPaging() {
  const lenders = ref([])
  const loading = ref(false)
  let hasPaged = false

  // once paged, the loaded count is the offset and page one's list is stale
  const applyFirstPage = (response) => {
    if (!hasPaged) lenders.value = response.more_emails_from || []
  }

  const fetchNextPage = async (timeline) => {
    if (loading.value || !lenders.value.length) return
    loading.value = true
    try {
      const pages = await Promise.all(
        lenders.value.map((record) => fetchOlderEmails(record, timeline.data)),
      )
      timeline.data = appendNew(
        timeline.data || [],
        pages.flatMap((page) => page.rows),
      )
      lenders.value = lenders.value.filter((_, i) => pages[i].hasMore)
      hasPaged = true
    } catch (error) {
      toast.error(error.messages?.[0] || __('Could not load older emails'))
    } finally {
      loading.value = false
    }
  }

  return {
    hasNextPage: computed(() => lenders.value.length > 0),
    loading,
    applyFirstPage,
    fetchNextPage,
    // a lent email extends the feed while its record has older ones
    isPagedRow: (row) =>
      isLentEmail(row) && lenders.value.some((record) => isFrom(row, record)),
  }
}

/** Frappe's history paging for the feed's own rows, plus the lent emails'. */
export function withLentEmailPaging(paginate, lentEmails, timeline) {
  return reactive({
    hasNextPage: computed(
      () => paginate.hasNextPage || lentEmails.hasNextPage.value,
    ),
    isFetchingNextPage: computed(
      () => paginate.isFetchingNextPage || lentEmails.loading.value,
    ),
    fetchNextPage: () => {
      paginate.fetchNextPage()
      lentEmails.fetchNextPage(timeline)
    },
    isPagedRow: (row) => paginate.isPagedRow(row) || lentEmails.isPagedRow(row),
    loadMore: paginate.loadMore,
  })
}

/**
 * The lent emails of older pages a reload keeps: those older than the new
 * first page's oldest from the same record, while that record has more.
 */
export function isOlderLentEmail(row, response) {
  const record = row.from_record
  const hasMore = (response.more_emails_from || []).some((lender) =>
    isFrom(row, lender),
  )
  if (!hasMore) return false
  const oldest = response.activities
    .filter((other) => isLentEmail(other) && isFrom(other, record))
    .map((other) => other.timestamp)
    .sort()[0]
  return Boolean(oldest && row.timestamp < oldest)
}

export function isLentEmail(row) {
  return row.type === 'email' && Boolean(row.from_record)
}

async function fetchOlderEmails(record, rows) {
  const start = (rows || []).filter(
    (row) => isLentEmail(row) && isFrom(row, record),
  ).length
  const response = await call(MORE_EMAILS_METHOD, { ...record, start })
  return {
    rows: response.activities.map((row) => lendRow(row, record)),
    hasMore: Boolean(response.has_more_emails),
  }
}

// a lead email that came in since the first page shifts the offset by one
function appendNew(rows, newRows) {
  const keys = new Set(rows.map((row) => row.key))
  return [...rows, ...newRows.filter((row) => !keys.has(row.key))]
}

function lendRow(row, record) {
  return {
    ...row,
    key: `${record.doctype}:${record.name}:${row.key}`,
    from_record: { doctype: record.doctype, name: record.name },
  }
}

function isFrom(row, record) {
  return (
    row.from_record?.doctype === record.doctype &&
    String(row.from_record?.name) === String(record.name)
  )
}
