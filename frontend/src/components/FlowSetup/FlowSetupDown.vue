<template>
  <!-- Flow cannot reach the AI: what is saved stays; retry, or carry on in guided Setup -->
  <div v-if="state.down" class="mb-3 mt-5" role="status">
    <p class="flex items-center gap-2 text-p-base text-ink-gray-8">
      <span
        class="lucide-cloud-off size-4 shrink-0 text-ink-gray-5"
        aria-hidden="true"
      />
      {{
        __(
          "I can't reach the AI right now. Everything you set up so far is saved.",
        )
      }}
    </p>
    <!-- one solid button on screen: an open piece still saves, so its button stays the primary one -->
    <div class="mt-4 flex flex-wrap items-center gap-2">
      <Button
        :variant="state.open ? 'subtle' : 'solid'"
        icon-left="lucide-rotate-cw"
        :label="__('Try again')"
        @click="setup.tryAgain()"
      />
      <Button
        v-if="!setup.isCompleted.value"
        icon-left="lucide-list-checks"
        :label="__('Set up myself')"
        :loading="state.busy"
        @click="setup.setUpMyself()"
      />
    </div>
  </div>
  <!-- a failure that may pass, such as a rate limit: Try again first -->
  <div v-else class="mb-3 mt-5 flex flex-wrap items-center gap-2" role="status">
    <p class="text-p-base text-ink-gray-8">
      {{ __("I couldn't answer that just now.") }}
    </p>
    <Button
      variant="ghost"
      icon-left="lucide-rotate-cw"
      :label="__('Try again')"
      @click="setup.tryAgain()"
    />
  </div>
</template>

<script setup>
import { Button } from 'frappe-ui'
import { inject } from 'vue'

const setup = inject('flowSetup')
const { state } = setup
</script>
