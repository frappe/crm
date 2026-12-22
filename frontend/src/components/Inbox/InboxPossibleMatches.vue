<!-- An Unmatched sender's possible leads and deals, the pane's first section: up to three one-line rows, each the record's icon, its title (opens it in a new tab), its status, why it may be the sender and Link, which links at once and adds the address or number to the record. "N more" opens the Link dialog, which suggests them all. Nothing shows while they load or when there are none; the pane loads them. On a phone the rows leave out the status and are taller, to tap. -->
<template>
  <section
    v-if="shown.length"
    class="flex shrink-0 flex-col py-2"
    :aria-label="__('Possible matches')"
  >
    <h3 class="flex h-8 items-center text-base-medium text-ink-gray-5">
      {{ __('Possible matches') }}
    </h3>
    <div
      v-for="match in shown"
      :key="`${match.doctype}:${match.name}`"
      class="flex items-center gap-2"
      :class="isPhone ? 'h-11' : 'h-9'"
    >
      <component
        :is="match.doctype === 'CRM Deal' ? DealsIcon : LeadsIcon"
        class="size-4 shrink-0 text-ink-gray-6"
        :aria-label="match.doctype === 'CRM Deal' ? __('Deal') : __('Lead')"
      />
      <a
        class="min-w-0 truncate text-base-medium text-ink-gray-8 hover:underline focus-visible:underline focus-visible:outline-none"
        :href="router.resolve(recordRoute(match)).href"
        target="_blank"
        rel="noopener"
      >
        {{ match.title }}
      </a>
      <span
        v-if="!isPhone && match.status"
        class="flex shrink-0 items-center gap-1 text-base text-ink-gray-6"
      >
        <IndicatorIcon :class="getStatusColor(match)" />
        {{ match.status }}
      </span>
      <Tooltip :text="getMatchReason(match).tooltip">
        <Badge
          class="shrink-0"
          variant="subtle"
          theme="gray"
          :label="getMatchReason(match).label"
        />
      </Tooltip>
      <Button
        class="ml-auto shrink-0"
        variant="ghost"
        iconLeft="lucide-link"
        :label="__('Link')"
        :disabled="unmatched.acting.value"
        @click="link(match)"
      />
    </div>
    <Button
      v-if="more"
      class="-ml-2 self-start"
      variant="ghost"
      :label="__('{0} more', [more])"
      @click="unmatched.openLink([item])"
    />
  </section>
</template>

<script setup>
import DealsIcon from '@/components/Icons/DealsIcon.vue'
import IndicatorIcon from '@/components/Icons/IndicatorIcon.vue'
import LeadsIcon from '@/components/Icons/LeadsIcon.vue'
import {
  usePossibleMatches,
  useUnmatchedActions,
} from '@/composables/inboxUnmatched'
import { isPhone } from '@/composables/phone'
import { statusesStore } from '@/stores/statuses'
import { recordRoute } from '@/utils/home'
import { getMatchReason } from '@/utils/inboxUnmatched'
import { Badge, Button, Tooltip } from 'frappe-ui'
import { computed } from 'vue'
import { useRouter } from 'vue-router'

const props = defineProps({
  /** The open Unmatched `get_items` row. */
  item: { type: Object, required: true },
})

const SHOWN = 3

const router = useRouter()
const unmatched = useUnmatchedActions()
const { getLeadStatus, getDealStatus } = statusesStore()

// the pane loads them, once per opening; the cached rows draw at once
const matches = usePossibleMatches(props.item)

const shown = computed(() => (matches.data || []).slice(0, SHOWN))
const more = computed(() => Math.max((matches.data || []).length - SHOWN, 0))

// the statuses store keeps each colour as its text class
function getStatusColor(match) {
  const getStatus = match.doctype === 'CRM Deal' ? getDealStatus : getLeadStatus
  return getStatus(match.status)?.color
}

function link(match) {
  unmatched.link([props.item], match)
}
</script>
