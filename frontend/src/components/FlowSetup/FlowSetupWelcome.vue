<template>
  <div class="flex h-full flex-col overflow-hidden lg:flex-row">
    <div
      class="flex min-w-0 flex-initial flex-col overflow-y-auto p-6 lg:w-[40%] lg:flex-none lg:py-10 lg:pe-4 lg:ps-16 min-[1400px]:ps-24"
    >
      <div class="my-auto flex flex-col items-start">
        <CRMLogo class="size-8 shrink-0" aria-hidden="true" />
        <h1 class="mt-5 text-3xl font-semibold text-ink-gray-9">
          {{ __('Set up your CRM') }}
        </h1>
        <FlowSetupWelcomeSteps class="mt-5" :frame="story.frame.value" />
        <!-- reaching for a choice stills the story, so the window holds still to read -->
        <div
          class="mt-6 flex flex-wrap items-center gap-2"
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
          class="mt-3 flex min-h-8 flex-wrap items-center gap-x-1 text-base text-ink-gray-5"
        >
          <!-- Learn more sits 4px after the note; wrapped onto its own line, its label lines up with the note's text -->
          <span class="me-2">{{
            __('Flow uses AI. Nothing is saved until you confirm.')
          }}</span>
          <Popover side="bottom" align="start">
            <template #trigger>
              <Button class="-ms-2" variant="ghost" :label="__('Learn more')" />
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
        <!-- opens the CRM; every step stays left, so Home's setup line brings the chat back -->
        <Button
          class="-ms-2 mt-5"
          variant="ghost"
          :label="__('Skip for now')"
          :loading="pressed === 'skip'"
          :disabled="Boolean(pressed)"
          @click="press('skip', setup.skipSetup)"
        />
      </div>
    </div>
    <!-- the CRM window: the same preview as the pane beside the chat, which "Set up with Flow" glides into -->
    <div
      v-if="$slots.window"
      class="min-h-[40%] flex-1 overflow-hidden px-6 pt-6 lg:h-full lg:min-h-0 lg:p-0"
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
import FlowSetupWelcomeSteps from './FlowSetupWelcomeSteps.vue'
import { Button, Popover } from 'frappe-ui'
import { createWelcomeStory } from './preview/welcomeStory'
import { inject, onBeforeUnmount, onMounted, ref } from 'vue'
import { useRoute } from 'vue-router'

const setup = inject('flowSetup')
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
