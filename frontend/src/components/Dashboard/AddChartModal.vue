<template>
  <Dialog v-model:open="show" :title="__('Add Chart')" @close="show = false">
    <template #default>
      <div class="flex flex-col gap-4">
        <FormControl
          v-model="chartType"
          type="select"
          :label="__('Chart Type')"
          :options="chartTypes"
        />
        <FormControl
          v-if="currentOptions.length"
          v-model="selectedChart[chartType]"
          type="select"
          :label="currentTypeLabel"
          :options="currentOptions"
        />
      </div>
    </template>
    <template #actions>
      <div class="flex items-center justify-end gap-2">
        <Button variant="outline" :label="__('Cancel')" @click="show = false" />
        <Button
          variant="solid"
          :label="__('Add')"
          :disabled="!canAddChart"
          @click="addChart"
        />
      </div>
    </template>
  </Dialog>
</template>

<script setup lang="ts">
import { getRandom } from '@/utils'
import { chartTypes, chartOptionsByType } from '@/composables/dashboard'
import { withoutEmpty } from '@/composables/homeWidget'
import { createResource, Dialog, FormControl, toast } from 'frappe-ui'
import { ref, reactive, inject, computed, watch } from 'vue'

const show = defineModel({
  type: Boolean,
  default: false,
})

const items = defineModel('items', {
  type: Array,
  default: () => [],
})

const fromDate = inject('fromDate', ref(''))
const toDate = inject('toDate', ref(''))
const filters = inject('filters', reactive({ period: '', user: '' }))

const chartType = ref('spacer')

const selectedChart = reactive<Record<string, string>>({})

const currentOptions = computed(
  () => chartOptionsByType.value[chartType.value] || [],
)
const currentTypeLabel = computed(
  () =>
    chartTypes.value.find((option) => option.value === chartType.value)
      ?.label || '',
)

watch(
  currentOptions,
  (options) => {
    if (!options.length) return
    const current = selectedChart[chartType.value]
    if (!options.some((option) => option.value === current)) {
      selectedChart[chartType.value] = options[0].value
    }
  },
  { immediate: true },
)

const canAddChart = computed(() => {
  if (chartType.value === 'spacer') return true
  return Boolean(selectedChart[chartType.value])
})

async function addChart() {
  if (!canAddChart.value) return
  show.value = false
  if (chartType.value == 'spacer') {
    items.value.push({
      name: 'spacer',
      type: 'spacer',
      layout: { x: 0, y: 0, w: 4, h: 2, i: 'spacer_' + getRandom(4) },
    })
  } else {
    await getChart(chartType.value)
  }
}

async function getChart(type: string) {
  const name = selectedChart[type]
  if (!name) return

  await createResource({
    url: 'crm.api.dashboard.get_chart',
    method: 'GET',
    params: withoutEmpty({
      name,
      from_date: fromDate.value,
      to_date: toDate.value,
      user: filters.user,
    }),
    auto: true,
    onSuccess: (data = {}) => {
      if (data?.error) {
        toast.error(data.error)
        return
      }

      let width = 4
      let height = 2

      if (['axis_chart', 'donut_chart'].includes(type)) {
        width = 10
        height = 7
      }

      items.value.push({
        name,
        type,
        layout: {
          x: 0,
          y: 0,
          w: width,
          h: height,
          i: name + '_' + getRandom(4),
        },
        data: data,
      })
    },
  })
}
</script>
