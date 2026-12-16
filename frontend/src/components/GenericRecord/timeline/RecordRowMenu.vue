<!-- A timeline row of a dialog record (a task, a note, a call): its right-click menu is Open, then the record dialog's ⋯ items (RecordActionsLoader), so the two never differ. The record loads on the first right-click (or menu key), while the menu shows Open; a computer only. -->
<template>
  <ActionContextMenu v-if="!isPhone" :groups="groups">
    <div
      class="flex w-full min-w-0"
      @pointerdown.capture="onPointerdown"
      @contextmenu.capture="request"
    >
      <slot />
    </div>
    <RecordActionsLoader
      v-if="isRequested"
      :doctype="doctype"
      :name="String(row.name)"
      :first="first"
      :keepHeaderItem="keepHeaderItem"
      quiet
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
import { opensRecord } from '@/utils/recordDialogActions'
import { openRecordDialog } from '@/utils/recordDialogOpen'
import { computed, inject, ref } from 'vue'
import { useRouter } from 'vue-router'

const props = defineProps({
  doctype: { type: String, required: true },
  /** The row's record, as the timeline has it. */
  row: { type: Object, required: true },
})

const router = useRouter()
// the record whose timeline this is: its own Open Deal is left out
const pageRecord = inject('timelineRecord', null)
const isRequested = ref(false)
const loaded = ref(null)
// a record that does not load keeps Open; its dialog says why
const isFailed = ref(false)

const first = computed(() => [
  {
    label: __('Open'),
    icon: 'lucide-arrow-up-right',
    onClick: () => openRecordDialog(router, props.doctype, props.row),
  },
])

const groups = computed(() => {
  if (loaded.value) return fromMenuOptions(loaded.value)
  if (isFailed.value) return groupsOf(first.value)
  return groupsOf(first.value, [{ label: __('Loading…'), disabled: true }])
})

function keepHeaderItem(item, doc) {
  return !opensRecord(item, doc, pageRecord?.value)
}

// the right button (or a Mac's Control-click) loads before the menu opens
function onPointerdown(event) {
  if (event.button === 2 || event.ctrlKey) request()
}

function request() {
  isRequested.value = true
}
</script>
