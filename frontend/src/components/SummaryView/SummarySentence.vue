<!-- The summary's setup as a sentence of buttons: "Show Count and Sum of Deal value + by Status", each button a menu that changes its part. -->
<template>
  <div
    v-if="setup"
    class="flex min-w-0 flex-wrap items-center gap-2 text-base text-ink-gray-5"
  >
    <span>{{ __('Show') }}</span>
    <Button :label="__('Count')" :tooltip="__('Every group has a count')" />
    <template v-for="(value, index) in setup.values" :key="valueKey(value)">
      <span>{{ __('and') }}</span>
      <Dropdown :options="summary.menus.value(index)">
        <template #default="{ open }">
          <Button
            :label="getValueLabel(value, summary.fields.value)"
            :iconRight="open ? 'lucide-chevron-up' : 'lucide-chevron-down'"
          />
        </template>
      </Dropdown>
    </template>
    <Dropdown v-if="addValueMenu.length" :options="addValueMenu">
      <Button
        icon="lucide-plus"
        :tooltip="__('Add a value')"
        :aria-label="__('Add a value')"
      />
    </Dropdown>
    <span>{{ __('by') }}</span>
    <Dropdown :options="summary.menus.groupBy.value">
      <template #default="{ open }">
        <Button
          :label="summary.groupLabel.value"
          :aria-label="__('Group by {0}', [summary.groupLabel.value])"
          :iconRight="open ? 'lucide-chevron-up' : 'lucide-chevron-down'"
        />
      </template>
    </Dropdown>
  </div>
</template>

<script setup>
import { getValueLabel } from '@/utils/summaryView'
import { Dropdown } from 'frappe-ui'
import { computed } from 'vue'

const props = defineProps({
  // useSummaryView's answer
  summary: { type: Object, required: true },
})

const setup = computed(() => props.summary.setup.value)
const addValueMenu = computed(() => props.summary.menus.addValue.value)

const valueKey = (value) => `${value.function}:${value.fieldname}`
</script>
