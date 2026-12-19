<template>
  <!-- the folded step rows above are the summary: this only opens the CRM -->
  <div class="pt-8">
    <h2 class="text-3xl font-semibold text-ink-gray-9">
      {{ __('Your CRM is ready.') }}
    </h2>
    <div class="mt-4 flex items-center gap-2">
      <Button
        variant="solid"
        :label="__('Open your CRM')"
        :loading="state.busy"
        @click="setup.openCrm()"
      />
    </div>
    <template v-if="next.length">
      <p class="mt-6 text-p-base text-ink-gray-8">
        {{ __('What do you want to do next?') }}
      </p>
      <div class="mt-3 flex flex-wrap items-center gap-2">
        <Button
          v-for="item in next"
          :key="item.key"
          :icon-left="item.icon"
          :label="item.label()"
          @click="item.open(setup)"
        />
      </div>
    </template>
  </div>
</template>

<script setup>
import { NEXT } from '../steps'
import { Button } from 'frappe-ui'
import { computed, inject, onMounted } from 'vue'

const setup = inject('flowSetup')
const { state } = setup

const next = computed(() => NEXT.filter((item) => !item.isDone(setup)))

onMounted(setup.loadLeadCount)
</script>
