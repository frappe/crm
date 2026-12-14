<!-- A timeline row of a dialog record (a task, a note, a call): its right-click menu is Open, then the record dialog's ⋯ items (RecordActionsLoader), so the two never differ. The record loads once the pointer rests on the row, or on a right-click; a computer only. -->
<template>
  <ActionContextMenu v-if="!isPhone" :groups="groups">
    <div
      class="flex w-full min-w-0"
      @pointerenter="requestSoon"
      @pointerleave="cancelRequest"
      @pointerdown.capture="(event) => event.button === 2 && request()"
      @contextmenu.capture="request"
    >
      <slot />
    </div>
    <RecordActionsLoader
      v-if="isRequested"
      :doctype="doctype"
      :name="String(row.name)"
      :first="first"
      @update="(options) => (loaded = options)"
      @failed="isFailed = true"
    />
  </ActionContextMenu>
  <slot v-else />
</template>

<script setup>
import ActionContextMenu from '@/components/ContextMenu/ActionContextMenu.vue'
import { fromMenuOptions, groupsOf } from '@/components/ContextMenu/recordMenu'
import RecordActionsLoader from '@/components/Modals/RecordActionsLoader'
import { isPhone } from '@/composables/phone'
import { openRecordDialog } from '@/utils/recordDialogOpen'
import { computed, onBeforeUnmount, ref } from 'vue'
import { useRouter } from 'vue-router'

const props = defineProps({
  doctype: { type: String, required: true },
  /** The row's record, as the timeline has it. */
  row: { type: Object, required: true },
})

// a pointer passing over the feed loads nothing
const REST_MS = 300

const router = useRouter()
const isRequested = ref(false)
const loaded = ref(null)
let requestTimer = null
onBeforeUnmount(() => clearTimeout(requestTimer))

const first = computed(() => [
  {
    label: __('Open'),
    icon: 'lucide-arrow-up-right',
    onClick: () => openRecordDialog(router, props.doctype, props.row),
  },
])

// a record that does not load (its toast says why) keeps Open
const isFailed = ref(false)
const groups = computed(() => {
  if (loaded.value) return fromMenuOptions(loaded.value)
  if (isFailed.value) return groupsOf(first.value)
  return groupsOf(first.value, [{ label: __('Loading…'), disabled: true }])
})

function request() {
  isRequested.value = true
}

function requestSoon() {
  requestTimer = setTimeout(request, REST_MS)
}

function cancelRequest() {
  clearTimeout(requestTimer)
}
</script>
