<!-- A phone record's quick actions, at the foot of the page: at most four, then More with the rest and the record's own actions. -->
<template>
  <nav
    class="grid shrink-0 auto-cols-fr grid-flow-col border-t border-outline-gray-2 bg-surface-base pb-[env(safe-area-inset-bottom)]"
    :aria-label="__('Quick actions')"
  >
    <button
      v-for="action in shown"
      :key="action.key"
      type="button"
      :class="BUTTON_CLASS"
      @click="emit('run', action.key)"
    >
      <span :class="action.icon" class="size-5" aria-hidden="true" />
      <span class="text-xs-medium">{{ __(action.label) }}</span>
    </button>
    <DropdownSheet :options="moreOptions" :title="title">
      <button type="button" :class="BUTTON_CLASS" class="w-full">
        <span class="lucide-ellipsis size-5" aria-hidden="true" />
        <span class="text-xs-medium">{{ __('More') }}</span>
      </button>
    </DropdownSheet>
  </nav>
</template>

<script setup>
import DropdownSheet from '@/components/DropdownSheet.vue'
import {
  SHOWN_QUICK_ACTIONS,
  getScriptActionGroups,
} from '@/utils/recordPagePhone'
import { toast } from 'frappe-ui'
import { computed } from 'vue'

const props = defineProps({
  /** The More sheet's title: the record's. */
  title: { type: String, required: true },
  /** `{ key, label, icon }` in bar order (getQuickActions). */
  actions: { type: Array, required: true },
  canDuplicate: { type: Boolean, default: false },
  canDelete: { type: Boolean, default: false },
  /** `[{ source, actions }]`: each form script's header actions. */
  scriptActionSources: { type: Array, default: () => [] },
})

const emit = defineEmits(['run', 'duplicate', 'openDesk', 'delete'])

const BUTTON_CLASS =
  'flex min-h-14 flex-col items-center justify-center gap-1 py-2 text-ink-gray-7 active:bg-surface-gray-2'

const shown = computed(() => props.actions.slice(0, SHOWN_QUICK_ACTIONS))

const moreOptions = computed(() =>
  [
    {
      group: 'Quick actions',
      hideLabel: true,
      options: props.actions.slice(SHOWN_QUICK_ACTIONS).map((action) => ({
        label: __(action.label),
        icon: action.icon,
        onClick: () => emit('run', action.key),
      })),
    },
    {
      group: 'Record',
      hideLabel: true,
      options: [
        { label: __('Copy link'), icon: 'lucide-link', onClick: copyLink },
        props.canDuplicate && {
          label: __('Duplicate'),
          icon: 'lucide-copy',
          onClick: () => emit('duplicate'),
        },
        {
          label: __('Open in Desk'),
          icon: 'lucide-external-link',
          onClick: () => emit('openDesk'),
        },
      ].filter(Boolean),
    },
    ...getScriptActionGroups(props.scriptActionSources).map((group) => ({
      ...group,
      options: group.options.map((action) => ({
        ...action,
        onClick: () => action.onClick?.(() => {}),
      })),
    })),
    props.canDelete && {
      group: 'Delete',
      hideLabel: true,
      options: [
        {
          label: __('Delete'),
          icon: 'lucide-trash-2',
          theme: 'red',
          onClick: () => emit('delete'),
        },
      ],
    },
  ].filter(Boolean),
)

async function copyLink() {
  await navigator.clipboard.writeText(window.location.href.split('#')[0])
  toast.success(__('Link copied'))
}
</script>
