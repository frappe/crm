<!-- A minimized call, drawn as the email writer's pill: the caller, the call's state and its buttons, at the window's bottom-right corner (useCallPillPlace). A click opens the call window; right-click lists the same actions. On a phone it is a bar, and a tap or a long-press opens those actions in a sheet. -->
<template>
  <div
    v-if="visible"
    ref="pill"
    class="fixed z-50 transition-[bottom,right] duration-150"
    :class="isPhone ? 'inset-x-4' : 'w-80'"
    :style="place"
    data-call-pill
  >
    <ActionContextMenu
      v-model:open="menuOpen"
      :groups="groups"
      :title="`${name} · ${status}`"
    >
      <div
        class="flex w-full items-center gap-1 rounded-6 bg-surface-elevation-2 shadow-md"
        :class="isPhone ? 'py-2 pl-3 pr-2' : 'py-1.5 pl-2 pr-1.5'"
      >
        <button
          ref="body"
          type="button"
          class="flex min-w-0 flex-1 items-center gap-2 text-left text-base"
          :class="isPhone ? 'h-10' : 'h-7'"
          @click="isPhone ? (menuOpen = true) : emit('open')"
        >
          <span
            class="flex shrink-0 items-center justify-center rounded-full"
            :class="ringing && 'ring-2 ring-outline-green-4'"
          >
            <Avatar
              v-if="contact.full_name || contact.image"
              :label="contact.full_name"
              :image="contact.image"
              :size="isPhone ? 'lg' : 'sm'"
            />
            <span
              v-else
              class="flex items-center justify-center rounded-full bg-surface-gray-3"
              :class="isPhone ? 'size-8' : 'size-5'"
              aria-hidden="true"
            >
              <span
                class="lucide-user text-ink-gray-6"
                :class="isPhone ? 'size-4' : 'size-3'"
              />
            </span>
          </span>
          <span class="truncate font-medium text-ink-gray-8">{{ name }}</span>
          <span class="shrink-0 text-ink-gray-5" aria-hidden="true">·</span>
          <span
            class="shrink-0 tabular-nums"
            :class="tone === 'red' ? 'text-ink-red-5' : 'text-ink-gray-5'"
          >
            {{ status }}
          </span>
        </button>
        <Button
          v-for="(action, index) in actions"
          :key="index"
          :icon="action.icon"
          :variant="action.theme || action.active ? 'subtle' : 'ghost'"
          :theme="action.theme || 'gray'"
          :size="isPhone ? 'lg' : 'sm'"
          class="shrink-0"
          :class="action.theme && 'rounded-full'"
          :label="action.label"
          :tooltip="action.label"
          :aria-pressed="action.active"
          @click="action.onClick"
        />
      </div>
    </ActionContextMenu>
  </div>
</template>

<script setup>
import ActionContextMenu from '@/components/ContextMenu/ActionContextMenu.vue'
import { useCallPillPlace } from '@/composables/callPill'
import { isPhone } from '@/composables/phoneLayout'
import { useLongPress } from '@/composables/useLongPress'
import { Avatar, Button } from 'frappe-ui'
import { computed, ref, useTemplateRef } from 'vue'

const props = defineProps({
  visible: { type: Boolean, default: false },
  /** { full_name, image, mobile_no } of the other side. */
  contact: { type: Object, required: true },
  /** The call's state: "Ringing…", a timer, "Call ended · 01:23". */
  status: { type: String, default: '' },
  /** 'red' for a call that did not connect. */
  tone: { type: String, default: null },
  /** An incoming call that waits for an answer. */
  ringing: { type: Boolean, default: false },
  /** The pill's buttons: [{ label, icon, theme?: 'red' | 'green', active?, onClick }]; a themed one starts or ends the call. */
  actions: { type: Array, default: () => [] },
  /** Actions only in the menu and the phone's sheet, such as Open deal. */
  moreActions: { type: Array, default: () => [] },
  /** The menu offers Open call: a call window shows this call. */
  openable: { type: Boolean, default: true },
})

const emit = defineEmits(['open'])

const menuOpen = ref(false)
const pill = useTemplateRef('pill')
const place = useCallPillPlace(pill, () => props.visible)

const name = computed(
  () => props.contact.full_name || props.contact.mobile_no || __('Unknown'),
)
const others = computed(() =>
  [...props.actions, ...props.moreActions].filter((action) => !action.theme),
)
// a menu row is red or plain: Accept loses its green there
const calls = computed(() =>
  props.actions
    .filter((action) => action.theme)
    .map((action) => ({
      ...action,
      theme: action.theme === 'red' ? 'red' : undefined,
    })),
)
const groups = computed(() => [
  {
    items:
      props.openable && !isPhone.value
        ? [
            {
              label: __('Open call'),
              icon: 'lucide-maximize-2',
              onClick: () => emit('open'),
            },
          ]
        : [],
  },
  { items: others.value },
  { items: calls.value },
])

useLongPress(useTemplateRef('body'), () => (menuOpen.value = true))
</script>

<style>
/* A minimized email pill folds behind the call's pill and fans out above it (useCallPillPlace). */
body[data-call-deck] [data-email-pill].fixed {
  transition:
    bottom 150ms,
    transform 150ms;
  transform-origin: bottom center;
}
body[data-call-deck='folded'] [data-email-pill].fixed {
  bottom: calc(var(--call-pill-bottom) + 0.5rem);
  transform: scale(0.94);
}
body[data-call-deck='fanned'] [data-email-pill].fixed {
  bottom: calc(var(--call-pill-bottom) + var(--call-pill-height) + 0.5rem);
}
</style>
