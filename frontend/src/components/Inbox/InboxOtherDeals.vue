<!-- The Inbox details panel's "Other deals at <organization>": the organization's open deals but this one, the latest first, at most five; with more, a link to the organization's page lists them all. -->
<template>
  <InboxPanelList
    :title="__('Other deals at {0}', [organizationTitle])"
    :count="hasMore ? `${SHOWN}+` : rows.length"
    :items="items"
    :loading="!deals.data && deals.loading"
    :emptyLabel="__('No other open deals')"
  >
    <template v-if="hasMore" #footer>
      <Button
        class="mx-2 mt-1 self-start"
        variant="ghost"
        :label="__('View all at {0}', [organizationTitle])"
        :route="getDoctypeRoute('CRM Organization', organization)"
      />
    </template>
  </InboxPanelList>
</template>

<script setup>
import IndicatorIcon from '@/components/Icons/IndicatorIcon.vue'
import InboxPanelList from '@/components/Inbox/InboxPanelList.vue'
import { statusesStore } from '@/stores/statuses'
import { getDoctypeRoute } from '@/utils/doctypeRoutes'
import { Button, createListResource, dayjs } from 'frappe-ui'
import { computed, markRaw, watch } from 'vue'

// the panel also passes doctype, doc and section
defineOptions({ inheritAttrs: false })

const props = defineProps({
  /** The open deal, left out. */
  docname: { type: String, required: true },
  organization: { type: String, required: true },
  /** The organization's title, as the deal's Link shows it. */
  organizationTitle: { type: String, required: true },
})

const SHOWN = 5
const CLOSED_TYPES = ['Won', 'Lost']

const { dealStatuses, getDealStatus } = statusesStore()
// the statuses load with the app; until then no status counts as closed
const closedStatuses = computed(() =>
  (dealStatuses.data || [])
    .filter((status) => CLOSED_TYPES.includes(status.type))
    .map((status) => status.name),
)

// one more than shown, to know there are more
const deals = createListResource({
  doctype: 'CRM Deal',
  fields: [
    'name',
    'status',
    'lead_name',
    'first_name',
    'last_name',
    'creation',
  ],
  filters: getFilters(),
  orderBy: 'modified desc',
  pageLength: SHOWN + 1,
  cache: ['inboxOtherDeals', props.organization, props.docname],
  auto: true,
})
// statuses that arrive after the first load leave the closed deals out
watch(closedStatuses, () => {
  deals.update({ filters: getFilters() })
  deals.reload()
})

function getFilters() {
  return [
    ['organization', '=', props.organization],
    ['name', '!=', props.docname],
    ...(closedStatuses.value.length
      ? [['status', 'not in', closedStatuses.value]]
      : []),
  ]
}

const rows = computed(() => (deals.data || []).slice(0, SHOWN))
const hasMore = computed(() => (deals.data || []).length > SHOWN)

const items = computed(() =>
  rows.value.map((deal) => ({
    name: deal.name,
    label: getDealLabel(deal),
    detail: deal.status,
    to: getDoctypeRoute('CRM Deal', deal.name),
    icon: markRaw(IndicatorIcon),
    iconProps: { class: getDealStatus(deal.status)?.color },
  })),
)

// a deal has no title of its own: its person, else when it was made
function getDealLabel(deal) {
  const person = [deal.first_name, deal.last_name].filter(Boolean).join(' ')
  return (
    deal.lead_name ||
    person ||
    __('Deal of {0}', [dayjs(deal.creation).format('D MMM YYYY')])
  )
}
</script>
