<template>
  <div class="flex h-full flex-col">
    <header
      class="flex h-[42px] shrink-0 items-center justify-between border-b border-outline-gray-1 px-5"
    >
      <div class="flex items-center gap-1 text-lg">
        <span class="text-ink-gray-5">{{ __('Leads') }}</span>
        <span class="text-ink-gray-4">/</span>
        <span class="lucide-align-justify ms-1 size-4 text-ink-gray-7" />
        <span class="text-ink-gray-9">{{ __('List') }}</span>
        <span class="lucide-chevron-down ms-1 size-4 text-ink-gray-6" />
      </div>
      <Button
        variant="solid"
        icon-left="lucide-plus"
        :label="__('Create')"
        tabindex="-1"
      />
    </header>

    <div class="flex h-[60px] shrink-0 items-center gap-2 px-5">
      <Button
        :label="__('Filter')"
        icon-left="lucide-list-filter"
        tabindex="-1"
      />
      <Button
        :label="__('Sort')"
        icon-left="lucide-arrow-down-up"
        tabindex="-1"
      />
    </div>

    <div class="relative min-h-0 flex-1 px-5">
      <List :columns="WIDTHS" :row-height="40">
        <ListHeader class="rounded-4 bg-surface-gray-2">
          <ListHeaderCell>{{ __('Name') }}</ListHeaderCell>
          <ListHeaderCell>{{ __('Source') }}</ListHeaderCell>
          <ListHeaderCell>{{ __('Lead owner') }}</ListHeaderCell>
          <ListHeaderCell>{{ __('Status') }}</ListHeaderCell>
          <ListHeaderCell>{{ __('Organization') }}</ListHeaderCell>
        </ListHeader>
        <TransitionGroup v-bind="ROW_FADE">
          <div
            v-for="row in rows"
            :key="row.key"
            :class="row.draft && 'opacity-60'"
          >
            <ListRows v-slot="{ item, value }" :items="[row]" row-key="key">
              <ListRow :value="value">
                <ListCell>
                  <span
                    class="flex min-w-0 items-center gap-2 text-base text-ink-gray-9"
                  >
                    <Avatar :label="item.name" size="sm" />
                    <span class="truncate">{{ item.name }}</span>
                  </span>
                </ListCell>
                <ListCell>
                  <span class="truncate text-base text-ink-gray-8">
                    {{ item.source }}
                  </span>
                </ListCell>
                <ListCell>
                  <Transition v-bind="OWNER_IN">
                    <span
                      v-if="item.owner"
                      :key="item.owner.name"
                      class="flex min-w-0 items-center gap-1.5 text-base text-ink-gray-8"
                      :class="item.planned && plannedFaint && 'opacity-60'"
                    >
                      <Avatar
                        :label="item.owner.name"
                        :image="item.owner.image"
                        size="sm"
                      />
                      <span class="truncate">{{ item.owner.name }}</span>
                    </span>
                  </Transition>
                </ListCell>
                <ListCell>
                  <span
                    class="flex items-center gap-1.5 text-base text-ink-gray-8"
                  >
                    <StatusDot :class="STATUS_COLOR[item.status]" />
                    {{ __(item.status) }}
                  </span>
                </ListCell>
                <ListCell>
                  <span class="truncate text-base text-ink-gray-8">
                    {{ item.organization }}
                  </span>
                </ListCell>
              </ListRow>
            </ListRows>
          </div>
        </TransitionGroup>
      </List>
      <div
        v-if="!rows.length"
        class="flex h-12 items-center px-3 text-base text-ink-gray-5"
      >
        {{ __('No leads yet') }}
      </div>

      <!-- a still of the open "Assign to" menu: who a lead can go to -->
      <Transition v-bind="MENU_IN">
        <div
          v-if="team"
          class="absolute start-[7.5rem] top-14 z-10 w-60 rounded-6 bg-surface-elevation-2 p-1 shadow-xl"
        >
          <div class="flex h-7 items-center px-2 text-sm text-ink-gray-5">
            {{ __('Assign to') }}
          </div>
          <TransitionGroup v-bind="ROW_FADE">
            <div
              v-for="person in team"
              :key="person.key"
              class="flex h-8 items-center gap-2 px-2 text-base text-ink-gray-8"
            >
              <Avatar :label="person.name" :image="person.image" size="sm" />
              <span class="min-w-0 flex-1 truncate">{{ person.name }}</span>
              <Badge v-if="person.invited" :label="__('Invited')" />
            </div>
          </TransitionGroup>
        </div>
      </Transition>
    </div>
  </div>
</template>

<script setup>
import { COLUMNS } from './previewCamera'
import { STATUS_COLOR, StatusDot } from '@/components/Setup/setupPreviewData'
import { Avatar, Badge, Button } from 'frappe-ui'
import {
  List,
  ListCell,
  ListHeader,
  ListHeaderCell,
  ListRow,
  ListRows,
} from 'frappe-ui/list'

defineProps({
  rows: { type: Array, required: true },
  /** People for the open "Assign to" menu; none hides it. */
  team: { type: Array, default: null },
  /** Owners the rule would give show faint while the rule is a draft. */
  plannedFaint: { type: Boolean, default: false },
})

const WIDTHS = Object.values(COLUMNS).map((width) => `${width}px`)

const ROW_FADE = {
  enterActiveClass:
    'transition duration-500 ease-[cubic-bezier(.2,.8,.2,1)] motion-reduce:transition-none',
  enterFromClass: 'opacity-0 -translate-y-2',
  leaveActiveClass: 'hidden',
}
const OWNER_IN = {
  mode: 'out-in',
  enterActiveClass: 'transition duration-300 motion-reduce:transition-none',
  enterFromClass: 'opacity-0 scale-90',
}
const MENU_IN = {
  enterActiveClass:
    'transition duration-300 ease-[cubic-bezier(.2,.8,.2,1)] motion-reduce:transition-none',
  enterFromClass: 'opacity-0 -translate-y-1',
  leaveActiveClass: 'transition duration-150 motion-reduce:transition-none',
  leaveToClass: 'opacity-0',
}
</script>
