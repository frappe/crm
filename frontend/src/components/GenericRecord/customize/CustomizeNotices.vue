<!-- What the Customize page says under the tab bar: how to use it, or why part of it can't change and where to change that, or why Save was refused. -->
<template>
  <div class="flex flex-col gap-2 px-5 pt-4">
    <Alert
      v-for="notice in notices"
      :key="notice.title"
      :theme="notice.theme"
      :icon="notice.theme !== 'gray'"
      :title="notice.title"
      :description="notice.description"
      :primaryAction="notice.action"
    >
      <template v-if="notice.lines" #description>
        <ul class="flex flex-col gap-1">
          <li v-for="line in notice.lines" :key="line">{{ line }}</li>
        </ul>
      </template>
    </Alert>
    <p v-if="footnote" class="px-3.5 text-p-sm text-ink-gray-5">
      {{ footnote }}
    </p>
  </div>
</template>

<script setup>
import { Alert } from 'frappe-ui'

defineProps({
  /** `[{ theme: 'gray' | 'amber' | 'red', title, description?, lines?, action?: { label, onClick } }]` */
  notices: { type: Array, required: true },
  /** A quiet line under them. */
  footnote: { type: String, default: '' },
})
</script>
