<!-- A stack of up to three avatars and a +N, or the placeholder when there is nobody. One person also shows their name. -->
<template>
  <span v-if="!people.length" class="truncate text-base text-ink-gray-4">
    {{ placeholder }}
  </span>
  <span v-else class="flex min-w-0 items-center gap-1.5">
    <span class="isolate flex shrink-0 -space-x-1.5">
      <!-- each avatar sits above the next, so its status dot stays in view -->
      <Tooltip
        v-for="(person, index) in visible"
        :key="person.id"
        :text="person.name"
      >
        <span
          v-if="person.icon"
          class="relative grid size-5 place-items-center rounded-full bg-surface-gray-3 text-ink-gray-7 ring-2 ring-outline-base"
          :style="{ zIndex: visible.length - index }"
        >
          <span class="size-3" :class="person.icon" aria-hidden="true" />
        </span>
        <UserAvatar
          v-else
          class="ring-2 ring-outline-base"
          :style="{ zIndex: visible.length - index }"
          :user="person.id"
          :label="person.name"
          :image="person.image"
          size="sm"
        />
      </Tooltip>
      <span
        v-if="overflow"
        class="grid size-5 place-items-center rounded-full bg-surface-gray-3 text-xs font-medium text-ink-gray-7 ring-2 ring-outline-base"
      >
        +{{ overflow }}
      </span>
    </span>
    <span v-if="people.length === 1" class="truncate text-base text-ink-gray-8">
      {{ people[0].name }}
    </span>
  </span>
</template>

<script setup>
import UserAvatar from '@/components/UserAvatar.vue'
import { Tooltip } from 'frappe-ui'
import { computed } from 'vue'

const MAX_AVATARS = 3

const props = defineProps({
  /** `{ id, name, image, icon }`; an `icon` (lucide class) draws in place of an avatar. */
  people: { type: Array, required: true },
  placeholder: { type: String, required: true },
})

const visible = computed(() => props.people.slice(0, MAX_AVATARS))
const overflow = computed(() => Math.max(0, props.people.length - MAX_AVATARS))
</script>
