<template>
  <div class="flex h-full flex-col overflow-hidden text-center">
    <div
      class="flex min-w-0 flex-1 flex-col items-center justify-center overflow-y-auto p-6"
    >
      <CRMLogo class="size-12 shrink-0" aria-hidden="true" />
      <h1 class="mt-6 text-5xl font-semibold text-ink-gray-9">
        {{ title }}
      </h1>
      <!-- reaching for a choice stills the story, so the window holds still to read -->
      <div
        class="mt-6 flex items-center justify-center gap-2"
        @pointerover="story.settle"
        @focusin="story.settle"
      >
        <Button
          variant="solid"
          size="md"
          :label="__('Set up with Flow')"
          :loading="pressed === 'flow'"
          :disabled="Boolean(pressed)"
          @click="press('flow', setup.startWithFlow)"
          @pointerenter="forward = true"
          @pointerleave="forward = false"
          @focus="forward = true"
          @blur="forward = false"
        >
          <template #prefix><FlowIcon class="size-4" /></template>
        </Button>
        <Button
          variant="subtle"
          size="md"
          icon-left="lucide-list-checks"
          :label="__('Set up myself')"
          :loading="pressed === 'guided'"
          :disabled="Boolean(pressed)"
          @click="press('guided', setup.setUpMyself)"
        />
      </div>
      <div
        class="mt-3 flex min-h-8 flex-wrap items-center justify-center gap-x-1 text-base text-ink-gray-5"
      >
        <span>{{
          __('Flow uses AI. Nothing is saved until you confirm.')
        }}</span>
        <Popover side="bottom" align="center">
          <template #trigger>
            <Button variant="ghost" :label="__('Learn more')" />
          </template>
          <div class="flex w-[26rem] flex-col gap-3 p-4">
            <div
              class="flex items-center gap-2 text-base font-medium text-ink-gray-9"
            >
              <FlowIcon class="size-4" />{{ __('Flow and AI') }}
            </div>
            <div v-for="row in notice" :key="row.label" class="flex gap-3">
              <span class="w-24 shrink-0 text-p-base text-ink-gray-5">
                {{ row.label }}
              </span>
              <span class="min-w-0 flex-1 text-p-base text-ink-gray-8">
                {{ row.text }}
              </span>
            </div>
          </div>
        </Popover>
      </div>
    </div>
    <!-- the CRM window: the same preview as the pane beside the chat, which "Set up with Flow" glides into -->
    <div
      v-if="$slots.window"
      class="h-[56%] shrink-0 overflow-hidden px-6 pt-6"
    >
      <slot
        name="window"
        :story="story.frame.value"
        :forward="forward || pressed === 'flow'"
      />
    </div>
  </div>
</template>

<script setup>
import CRMLogo from '@/components/Icons/CRMLogo.vue'
import FlowIcon from '@/components/Icons/FlowIcon.vue'
import { usersStore } from '@/stores/users'
import { Button, Popover } from 'frappe-ui'
import { createWelcomeStory } from './preview/welcomeStory'
import { computed, inject, onBeforeUnmount, onMounted, ref } from 'vue'
import { useRoute } from 'vue-router'

const setup = inject('flowSetup')
const { getUser } = usersStore()

// a placeholder user has only the email's local part: leave the name out until it loads
const title = computed(() => {
  const user = getUser()
  return user?.first_name && !user.placeholder
    ? __('Welcome to Frappe CRM, {0}', [user.first_name])
    : __('Welcome to Frappe CRM')
})

// ?t=<ms> holds the story at that moment, for screenshots
const story = createWelcomeStory({
  held: useRoute().query.t,
  reduced: window.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches,
})
onMounted(story.start)
onBeforeUnmount(story.stop)

// "Set up with Flow" hovered: the window comes forward
const forward = ref(false)

const pressed = ref('')
async function press(choice, action) {
  // the window leaves for the chat in its done state, as the pane's copy draws it
  story.settle()
  pressed.value = choice
  try {
    await action()
  } finally {
    pressed.value = ''
  }
}

const notice = [
  {
    label: __('What it does'),
    text: __(
      'Flow is the assistant built into Frappe CRM. It drafts each part of setup, and you confirm before anything is saved.',
    ),
  },
  {
    label: __('Which AI'),
    text: __('The AI model set up for Flow on this site.'),
  },
  {
    label: __('Your data'),
    text: __(
      'It stays on your site. The AI gets only what a step needs: the pages of your website and your answers here.',
    ),
  },
  {
    label: __('Turn it off'),
    text: __('Pick Set up myself to set up without it.'),
  },
]
</script>
