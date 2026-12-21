<template>
  <ol
    class="grid grid-cols-[auto_auto_minmax(0,1fr)] gap-x-3"
    :aria-label="__('What setup covers')"
  >
    <li
      v-for="step in steps"
      :key="step.key"
      class="col-span-3 grid h-9 grid-cols-subgrid items-center text-base"
      :aria-current="step.status === 'current' ? 'step' : undefined"
    >
      <span
        class="size-4 shrink-0 transition-colors duration-300 motion-reduce:transition-none"
        :class="ICONS[step.status]"
        aria-hidden="true"
      />
      <span
        class="font-medium transition-colors duration-300 motion-reduce:transition-none"
        :class="TITLES[step.status]"
      >
        {{ step.title }}
      </span>
      <span
        class="truncate transition-colors duration-300 motion-reduce:transition-none"
        :class="
          step.status === 'current' ? 'text-ink-gray-7' : 'text-ink-gray-5'
        "
      >
        {{ step.text }}
      </span>
    </li>
  </ol>
</template>

<script setup>
import { getStorySteps } from './preview/welcomeStory'
import { computed } from 'vue'

/* The welcome's setup steps, played with the window's story: the step it is on lights up, then checks. */
const props = defineProps({
  /** The welcome story's frame (welcomeStory.js). */
  frame: { type: Object, required: true },
})

const ICONS = {
  next: 'lucide-circle text-ink-gray-4',
  current: 'lucide-circle-dot text-ink-gray-9',
  done: 'lucide-circle-check text-ink-green-5',
}

const TITLES = {
  next: 'text-ink-gray-5',
  current: 'text-ink-gray-9',
  done: 'text-ink-gray-7',
}

const LABELS = {
  website: [__('Website'), __('your brand, read from your site')],
  leads: [__('Leads'), __('where your leads come from')],
  team: [__('Team'), __('who sells with you')],
  owners: [__('Owners'), __('who gets which lead')],
}

const steps = computed(() =>
  getStorySteps(props.frame).map((step) => {
    const [title, text] = LABELS[step.key]
    return { ...step, title, text }
  }),
)
</script>
