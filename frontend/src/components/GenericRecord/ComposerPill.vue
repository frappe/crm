<!-- The collapsed composer: Reply to the record (or Add a comment) and, unless the page leaves it out, a Comment button; a waiting draft shows its opening words, as Gameplan's minimized comment box does. -->
<template>
  <div
    class="flex items-center gap-1 rounded-6 bg-surface-elevation-2 py-1.5 pl-2 pr-1.5 shadow-md"
    data-composer-pill
  >
    <!-- h-7, a button's height, so a pill with no buttons is as tall as one with them;
         the tooltip names the page's key that opens the same writer -->
    <ShortcutTooltip
      :label="canEmail ? __('Reply') : __('Add a comment')"
      :combo="getShortcutCombo(canEmail ? emailShortcut : SHORTCUTS.comment)"
      :disabled="Boolean(draft)"
    >
      <button
        type="button"
        class="flex h-7 min-w-0 flex-1 items-center gap-2 text-left text-base text-ink-gray-5"
        @click="emit('open', draft || primary)"
      >
        <Avatar
          :label="user.full_name || user.email"
          :image="user.user_image"
          size="sm"
        />
        <span v-if="draft" class="truncate text-ink-gray-7">
          {{ draftPreview }}
        </span>
        <span v-else class="truncate">
          {{ canEmail ? __('Reply to {0}', [title]) : __('Add a comment...') }}
        </span>
      </button>
    </ShortcutTooltip>
    <Button
      v-if="draft"
      icon="lucide-maximize-2"
      variant="ghost"
      size="sm"
      class="shrink-0"
      :label="draftLabel"
      :tooltip="draftLabel"
      @click="emit('open', draft)"
    />
    <!-- named and filled, so Comment reads as the second way to write -->
    <ShortcutTooltip
      v-if="canEmail && canComment"
      :label="__('Comment')"
      :combo="getShortcutCombo(SHORTCUTS.comment)"
    >
      <Button
        iconLeft="lucide-message-square"
        size="sm"
        class="shrink-0"
        :label="__('Comment')"
        @click="emit('open', 'comment')"
      />
    </ShortcutTooltip>
  </div>
</template>

<script setup>
import ShortcutTooltip from '@/components/ShortcutTooltip.vue'
import { usersStore } from '@/stores/users'
import { SHORTCUTS, getShortcutCombo } from '@/utils/shortcuts'
import { Avatar } from 'frappe-ui'
import { computed } from 'vue'

const props = defineProps({
  /** The record's title as the header shows it. */
  title: { type: String, required: true },
  canEmail: { type: Boolean, default: false },
  /** Shows the Comment button beside Reply. */
  canComment: { type: Boolean, default: true },
  /** The key that opens the email writer on this page: E on a record. */
  emailShortcut: { type: Object, default: () => SHORTCUTS.email },
  /** The closed writer an unsent draft waits in: 'email', 'comment' or null. */
  draft: { type: String, default: null },
  /** The draft's opening words. */
  draftText: { type: String, default: '' },
})

const emit = defineEmits(['open'])

// the store swaps in the full user once users load
const { getUser } = usersStore()
const user = computed(() => getUser())
const primary = computed(() => (props.canEmail ? 'email' : 'comment'))
// trailing dots give way to the ellipsis; a draft of only images names itself
const draftPreview = computed(() =>
  props.draftText
    ? `${props.draftText.replace(/[.\s]+$/, '')}...`
    : draftLabel.value,
)
const draftLabel = computed(() =>
  props.draft === 'email' ? __('Open email draft') : __('Open comment draft'),
)
</script>
