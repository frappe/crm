<!-- A palette row: icon, title, a snippet under it, then its note (such as "This deal"), else why it matched (else its value, such as a view's list), note (a disabled row's reason), badge, check, its keys or step. A row with an address is a link, so Ctrl or middle click opens a new tab. On a phone (`touch`) it is one 48 px line: the snippet joins the value lane, and the type gives way to a value or a badge. -->
<template>
  <component
    :is="href ? 'a' : 'div'"
    :href="href || undefined"
    :tabindex="href ? -1 : undefined"
    class="flex w-full min-w-0 items-center"
    :aria-disabled="command.disabled || undefined"
    :class="[touch ? touchClass : deskClass]"
    @mousedown="onMousedown"
    @click="onClick"
  >
    <Icon
      v-if="command.icon"
      :icon="command.icon"
      class="shrink-0"
      :class="[
        touch ? 'me-3.5 size-[18px]' : 'me-2.5 size-3.5',
        command.disabled
          ? 'text-ink-gray-3'
          : active && !touch
            ? 'text-ink-gray-7'
            : 'text-ink-gray-5',
        { 'animate-spin': command.spin },
      ]"
    />
    <!-- beside a value on a phone the title keeps its width; the value gives way -->
    <div
      class="flex min-w-0 flex-col gap-0.5"
      :class="touch && laneText ? 'max-w-[65%] flex-none' : 'flex-1'"
    >
      <span class="overflow-hidden text-ellipsis whitespace-nowrap">
        <MarkedText
          v-if="touch && command.markTitle"
          :parts="markQuery(title, markText)"
        />
        <template v-else>{{ title }}</template>
      </span>
      <span
        v-if="command.snippet && !touch"
        class="overflow-hidden text-ellipsis whitespace-nowrap text-xs text-ink-gray-5"
      >
        <MarkedText :text="command.snippet" />
      </span>
    </div>
    <span
      v-if="laneValue"
      class="ms-3 min-w-0 truncate text-ink-gray-5"
      :class="touch ? 'flex-1 text-end text-base' : 'max-w-[40%] text-xs'"
    >
      <MarkedText :parts="markQuery(laneValue, markText)" />
    </span>
    <span
      v-else-if="touch && command.snippet"
      class="ms-3 min-w-0 flex-1 truncate text-end text-base text-ink-gray-5"
    >
      <MarkedText :text="command.snippet" />
    </span>
    <span
      v-else-if="command.value"
      class="ms-3 min-w-0 truncate text-ink-gray-5"
      :class="touch ? 'flex-1 text-end text-base' : 'max-w-[40%] text-xs'"
    >
      {{ command.value }}
    </span>
    <span
      v-if="
        command.subtitle &&
        !(touch && (matched || command.note || command.badge))
      "
      class="ms-3 shrink-0 truncate text-ink-gray-4"
      :class="touch ? 'max-w-[40%] text-base' : 'max-w-[45%] text-xs'"
    >
      {{ command.subtitle }}
    </span>
    <!-- a phone draws no pill: the note's color is enough -->
    <span
      v-if="command.badge"
      class="shrink-0"
      :class="[
        touch
          ? 'ms-3 text-base'
          : 'ms-2 rounded-4 bg-surface-gray-2 px-1.5 py-0.5 text-xs',
        command.badgeClass || 'text-ink-gray-5',
      ]"
    >
      {{ command.badge }}
    </span>
    <LucideCheck
      v-if="command.checked"
      class="ms-3 shrink-0 text-ink-gray-7"
      :class="touch ? 'size-4' : 'size-3.5'"
    />
    <!-- the keys come last, so they line up at the row's end -->
    <template v-if="keys && !touch">
      <kbd
        v-for="(key, index) in keys"
        :key="key"
        class="shrink-0 rounded-1 bg-surface-gray-2 px-1 py-0.5 font-sans text-xs text-ink-gray-5"
        :class="index ? 'ms-1' : 'ms-3'"
      >
        {{ key }}
      </kbd>
      <span
        v-if="command.keysNote"
        class="ms-1 shrink-0 text-xs text-ink-gray-5"
      >
        {{ __(command.keysNote) }}
      </span>
    </template>
    <!-- a record's actions open with Right arrow: its lane shows the chevron while highlighted;
         a `chevronLane` row keeps the lane empty, so values line up with its neighbours' -->
    <LucideChevronRight
      v-if="hasChevronLane"
      class="ms-2 shrink-0 text-ink-gray-4"
      :class="[touch ? 'size-4' : 'size-3.5', { invisible: !isChevronShown }]"
    />
    <Button
      v-if="drill"
      class="shrink-0"
      :class="touch ? '-me-2 ms-2' : '-me-1 ms-1'"
      variant="ghost"
      :size="touch ? 'md' : 'sm'"
      icon="lucide-chevron-right"
      :aria-label="drill.label"
      @mousedown.prevent.stop
      @click.prevent.stop="onDrill"
    />
  </component>
</template>

<script setup>
import { Button } from 'frappe-ui'
import { computed } from 'vue'
import Icon from '@/components/Icon.vue'
import { markQuery, matchedAlias } from '@/utils/commandPalette'
import { singleKeysOn } from '@/composables/singleKeys'
import { getShortcutKeys, isSingleKeyShortcut } from '@/utils/shortcuts'
import LucideCheck from '~icons/lucide/check'
import LucideChevronRight from '~icons/lucide/chevron-right'
import MarkedText from './MarkedText.vue'

const props = defineProps({
  command: { type: Object, required: true },
  active: { type: Boolean, required: true },
  // the typed text: marks why a row whose title lacks it is listed
  query: { type: String, default: '' },
  // the row's address, when it opens one
  href: { type: String, default: '' },
  // a phone: 48 px rows, no key hints
  touch: { type: Boolean, default: false },
})

const emit = defineEmits(['drill'])

const title = computed(() =>
  props.command.translate === false
    ? props.command.title
    : __(props.command.title),
)

// fixed chips, else the declared shortcut's, as the platform names them;
// none for a single key while Preferences turns those off
const keys = computed(() => {
  if (props.command.keys) return props.command.keys
  const { shortcut } = props.command
  if (!shortcut || (!singleKeysOn.value && isSingleKeyShortcut(shortcut)))
    return null
  return getShortcutKeys(shortcut)
})

const deskClass = computed(() => [
  'rounded-4 px-2 text-sm',
  props.command.snippet ? 'py-1.5' : 'h-9',
  props.active ? 'bg-surface-gray-2' : '',
  props.command.disabled
    ? 'text-ink-gray-4'
    : props.active
      ? 'text-ink-gray-9'
      : props.command.quiet
        ? 'text-ink-gray-5'
        : 'text-ink-gray-6',
])

// no highlight for the active row: a finger presses one instead
const touchClass = computed(() => [
  'h-12 px-4 text-lg',
  props.command.disabled
    ? 'text-ink-gray-4'
    : props.command.quiet
      ? 'text-ink-gray-5 active:bg-surface-gray-2'
      : 'text-ink-gray-8 active:bg-surface-gray-2',
])

// a record's actions, as a row whose tap opens the record cannot show them on a phone
const hasActions = computed(() => Boolean(props.command.actions))

const hasChevronLane = computed(
  () =>
    props.command.children ||
    props.command.chevron ||
    props.command.chevronLane ||
    (hasActions.value && !props.touch),
)

const isChevronShown = computed(
  () =>
    props.command.children ||
    props.command.chevron ||
    (hasActions.value && props.active && !props.touch),
)

// the chevron button: the row's own Tab step, or on a phone a record's actions
const drill = computed(() => {
  if (props.command.tab?.drill) return props.command.tab
  if (props.touch && hasActions.value && !props.command.children)
    return props.command.actions
  return null
})

// a phone opens the step itself (a sheet or a level); a computer runs the row's own Tab
function onDrill() {
  if (props.touch) emit('drill', drill.value)
  else drill.value.run()
}

// the text the row holds: the typed one, or the close spelling found instead
const markText = computed(() => props.command.markText || props.query)

const matched = computed(() => matchedAlias(props.command, markText.value))

// its note (the open record's tie), else why the row matched, else its own
// value (a status, a role, a view's list)
const laneValue = computed(
  () => props.command.note || matched.value || props.command.value,
)

// a phone's value lane: the same, else its snippet
const laneText = computed(() => laneValue.value || props.command.snippet)

const isNewTab = (event) => event.ctrlKey || event.metaKey || event.shiftKey

// the browser opens a new tab itself; the option must not run the row too,
// and the search input keeps focus
function onMousedown(event) {
  if (!props.href || !isNewTab(event)) return
  event.preventDefault()
  event.stopPropagation()
}

// a plain click has already run the row on mousedown
function onClick(event) {
  if (props.href && !isNewTab(event)) event.preventDefault()
}
</script>
