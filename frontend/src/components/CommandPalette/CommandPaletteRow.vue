<!-- A palette row: icon, title, a snippet under it, then why it matched, its keys, note (a disabled row's reason), badge, check or step. A row with an address is a link, so Ctrl or middle click opens a new tab. -->
<template>
  <component
    :is="href ? 'a' : 'div'"
    :href="href || undefined"
    :tabindex="href ? -1 : undefined"
    class="flex w-full min-w-0 items-center rounded-4 px-2 text-sm"
    :aria-disabled="command.disabled || undefined"
    :class="[
      command.snippet ? 'py-1.5' : 'h-9',
      active ? 'bg-surface-gray-2' : '',
      command.disabled
        ? 'text-ink-gray-4'
        : active
          ? 'text-ink-gray-9'
          : 'text-ink-gray-6',
    ]"
    @mousedown="onMousedown"
    @click="onClick"
  >
    <Icon
      v-if="command.icon"
      :icon="command.icon"
      class="me-2.5 size-3.5 shrink-0"
      :class="[
        command.disabled
          ? 'text-ink-gray-3'
          : active
            ? 'text-ink-gray-7'
            : 'text-ink-gray-5',
        { 'animate-spin': command.spin },
      ]"
    />
    <div class="flex min-w-0 flex-1 flex-col gap-0.5">
      <span class="overflow-hidden text-ellipsis whitespace-nowrap">
        {{ command.translate === false ? command.title : __(command.title) }}
      </span>
      <span
        v-if="command.snippet"
        class="overflow-hidden text-ellipsis whitespace-nowrap text-xs text-ink-gray-5"
      >
        <MarkedText :text="command.snippet" />
      </span>
    </div>
    <span
      v-if="matched"
      class="ms-3 min-w-0 max-w-[40%] truncate text-xs text-ink-gray-5"
    >
      <MarkedText :parts="markQuery(matched, query)" />
    </span>
    <template v-if="command.keys && !touch">
      <kbd
        v-for="(key, index) in command.keys"
        :key="key"
        class="shrink-0 rounded-1 bg-surface-gray-2 px-1 py-0.5 font-sans text-xs text-ink-gray-5"
        :class="index ? 'ms-1' : 'ms-3'"
      >
        {{ key }}
      </kbd>
    </template>
    <span
      v-if="command.subtitle"
      class="ms-3 max-w-[45%] shrink-0 truncate text-xs text-ink-gray-4"
    >
      {{ command.subtitle }}
    </span>
    <span
      v-if="command.badge"
      class="ms-2 shrink-0 rounded-4 bg-surface-gray-2 px-1.5 py-0.5 text-xs"
      :class="command.badgeClass || 'text-ink-gray-5'"
    >
      {{ command.badge }}
    </span>
    <LucideCheck
      v-if="command.checked"
      class="ms-3 size-3.5 shrink-0 text-ink-gray-7"
    />
    <LucideChevronRight
      v-if="command.children"
      class="ms-2 size-3.5 shrink-0 text-ink-gray-4"
    />
    <Button
      v-if="command.tab?.drill"
      class="-me-1 ms-1 shrink-0"
      variant="ghost"
      size="sm"
      icon="lucide-chevron-right"
      :aria-label="command.tab.label"
      @mousedown.prevent.stop
      @click.prevent.stop="command.tab.run()"
    />
  </component>
</template>

<script setup>
import { Button } from 'frappe-ui'
import { computed } from 'vue'
import Icon from '@/components/Icon.vue'
import { markQuery, matchedAlias } from '@/utils/commandPalette'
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
  // a phone: no key hints
  touch: { type: Boolean, default: false },
})

const matched = computed(() => matchedAlias(props.command, props.query))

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
