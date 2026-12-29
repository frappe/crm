<!-- A section of the open sidebar: a quiet title, then its pages. A closed section keeps the page you are on. -->
<template>
  <div class="mt-1 flex flex-col">
    <h3 class="text-sm text-ink-gray-5">
      <button
        v-if="section.collapsible"
        type="button"
        class="group/title flex h-7 w-full select-none items-center gap-1 rounded-4 pe-2 ps-2 text-start transition hover:bg-surface-gray-2 focus-visible:bg-surface-gray-2 focus-visible:ring-0 focus-visible:focus-ring"
        :aria-expanded="opened"
        :aria-controls="bodyId"
        @click="opened = !opened"
      >
        <span class="flex-1 truncate">{{ __(section.name) }}</span>
        <span v-if="!opened" class="text-ink-gray-4">
          {{ section.views.length }}
        </span>
        <span
          class="lucide-chevron-right size-4 shrink-0 transition-transform duration-300 ease-in-out"
          :class="
            opened &&
            'rotate-90 opacity-0 group-hover/title:opacity-100 group-focus-visible/title:opacity-100'
          "
          aria-hidden="true"
        />
      </button>
      <span v-else class="flex h-7 select-none items-center ps-2">
        <span class="truncate">{{ __(section.name) }}</span>
      </span>
    </h3>
    <!-- Each row carries the gap above it, so the gap closes with the row and
         the sections below move in one smooth step. -->
    <nav :id="bodyId" class="flex flex-col" :aria-label="__(section.name)">
      <transition
        v-for="link in section.views"
        :key="link.key"
        enter-active-class="overflow-hidden transition-[max-height] duration-200 ease-out"
        leave-active-class="overflow-hidden transition-[max-height] duration-200 ease-out"
        enter-from-class="max-h-0"
        enter-to-class="max-h-8"
        leave-from-class="max-h-8"
        leave-to-class="max-h-0"
      >
        <!-- The gap is on an inner box: padding on the clipped one would keep 4px at max-height 0. -->
        <div v-show="isShown(link)">
          <div class="pt-1">
            <AppSidebarLink
              :link="link"
              :active="activeItem === link.key"
              @select="(event, key) => emit('select', event, key)"
            />
          </div>
        </div>
      </transition>
    </nav>
  </div>
</template>

<script setup>
import AppSidebarLink from '@/components/Layouts/AppSidebarLink.vue'
import { shownLinks } from '@/utils/navigation'
import { computed, ref, useId } from 'vue'

const props = defineProps({
  section: { type: Object, required: true },
  activeItem: { type: [String, Number], default: null },
})

const emit = defineEmits(['select'])

const opened = ref(props.section.opened)
const bodyId = useId()

const shown = computed(
  () => new Set(shownLinks(props.section, opened.value, props.activeItem)),
)

function isShown(link) {
  return shown.value.has(link)
}
</script>
