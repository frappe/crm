<!-- A note: its card in the Notes tab, one line elsewhere. Either opens the note. The card's ⋯ menu and right-click pin or unpin it; a "note_pin" row is one line: who pinned or unpinned it. -->
<template>
  <ActionContextMenu
    v-if="tab === 'notes'"
    :groups="groups"
    :title="__('Note')"
  >
    <!-- timeline-card: a phone's long-press on the title row opens the menu as a sheet -->
    <div
      class="timeline-card w-full cursor-pointer rounded-5 border bg-surface-base p-3 hover:bg-surface-gray-1"
      @click="open"
    >
      <div class="flex items-center gap-1.5">
        <Tooltip v-if="note.pinned" :text="pinnedText">
          <span
            class="lucide-pin size-3.5 shrink-0 text-ink-gray-5"
            :aria-label="pinnedText"
          />
        </Tooltip>
        <div
          class="min-w-0 flex-1 truncate text-base font-medium text-ink-gray-8"
        >
          {{ note.title }}
        </div>
        <!-- the menu opens in a portal; only the trigger's own click must not open the note -->
        <div class="-my-1.5 shrink-0" @click.stop>
          <DropdownSheet
            :options="menuOptions(groups)"
            :title="__('Note')"
            align="end"
          >
            <Button
              variant="ghost"
              icon="lucide-ellipsis"
              :label="__('Note actions')"
              :loading="busy"
            />
          </DropdownSheet>
        </div>
      </div>
      <!-- eslint-disable vue/no-v-html -->
      <div
        class="prose-f mt-1 text-p-base text-ink-gray-7"
        v-html="sanitizeHTML(note.content)"
      />
      <!-- eslint-enable vue/no-v-html -->
    </div>
  </ActionContextMenu>
  <TimelineLine
    v-else
    :author="activity.author?.fullname"
    :timestamp="activity.timestamp"
  >
    <template v-if="activity.type === 'note_pin'">
      {{ note.pinned ? __('pinned the note') : __('unpinned the note') }}
      <span class="font-medium text-ink-gray-8">{{ note.title }}</span>
    </template>
    <template v-else>
      {{ __('added a note') }}
      <button
        type="button"
        class="font-medium text-ink-gray-8 hover:underline"
        @click="open"
      >
        {{ note.title }}
      </button>
    </template>
  </TimelineLine>
</template>

<script setup>
import DropdownSheet from '@/components/DropdownSheet.vue'
import ActionContextMenu from '@/components/GenericRecord/timeline/ActionContextMenu.vue'
import { menuOptions } from '@/components/GenericRecord/timeline/rowMenu'
import TimelineLine from '@/components/GenericRecord/timeline/TimelineLine.vue'
import { usersStore } from '@/stores/users'
import { sanitizeHTML, timeAgo } from '@/utils'
import { getDoctypeRoute } from '@/utils/doctypeRoutes'
import { Button, Tooltip, call, toast } from 'frappe-ui'
import { computed, ref } from 'vue'
import { useRouter } from 'vue-router'

const props = defineProps({
  activity: { type: Object, required: true },
  tab: { type: String, default: 'activity' },
})

const emit = defineEmits(['changed'])

const router = useRouter()
const { getUser } = usersStore()
const note = computed(() => props.activity.data)
const busy = ref(false)

const groups = computed(() => [
  {
    items: [
      {
        label: note.value.pinned ? __('Unpin') : __('Pin'),
        icon: note.value.pinned ? 'lucide-pin-off' : 'lucide-pin',
        onClick: togglePin,
      },
    ],
  },
])

const pinnedText = computed(() => {
  if (!note.value.pinned_by) return __('Pinned')
  return __('Pinned by {0} · {1}', [
    getUser(note.value.pinned_by).full_name,
    __(timeAgo(note.value.pinned_on)),
  ])
})

// the note opens in its dialog, over the record; a save there reloads the timeline
function open() {
  router.push(getDoctypeRoute('FCRM Note', note.value.name))
}

// the timeline reloads in place: the note moves and its "pinned the note" row shows
async function togglePin() {
  busy.value = true
  try {
    await call('crm.fcrm.doctype.fcrm_note.fcrm_note.set_pinned', {
      name: note.value.name,
      pinned: !note.value.pinned,
    })
    emit('changed')
  } catch (error) {
    toast.error(error?.messages?.[0] || __('Could not change the pin'))
  } finally {
    busy.value = false
  }
}
</script>
