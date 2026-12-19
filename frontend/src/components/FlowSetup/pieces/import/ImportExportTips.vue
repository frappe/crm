<template>
  <Popover align="start">
    <template #trigger>
      <Button variant="ghost" :label="__('Start from an export')" />
    </template>
    <div class="flex w-[26rem] flex-col gap-1 p-4">
      <p class="pb-2 text-p-base text-ink-gray-8">
        {{
          __('Most tools export leads as a CSV or Excel file. Drop it here.')
        }}
      </p>
      <div
        v-for="tip in tips"
        :key="tip.tool"
        class="flex min-h-8 items-center gap-3 text-base"
      >
        <span class="w-28 shrink-0 text-ink-gray-5">{{ tip.tool }}</span>
        <span class="min-w-0 flex-1 truncate text-ink-gray-8">
          {{ tip.steps }}
        </span>
      </div>
    </div>
  </Popover>
</template>

<script setup>
import { Button, Popover } from 'frappe-ui'

// one line each: where another tool keeps its export of leads
const tips = [
  { tool: 'Google Sheets', steps: __('File › Download › CSV') },
  { tool: 'HubSpot', steps: __('Contacts › Export') },
  { tool: 'Zoho CRM', steps: __('Leads › ⋯ › Export Leads') },
]
</script>
