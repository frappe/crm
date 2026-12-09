<template>
  <HomeWidget
    :title="__('My tasks')"
    :subtitle="__('Open tasks assigned to you, soonest first')"
    :resource="resource"
    :viewAll="{ name: 'Tasks' }"
    :emptyText="emptyText[tab]"
    emptyIcon="lucide-square-check"
  >
    <template #tabs>
      <HomeTabs v-model="tab" :tabs="tabs" :counts="resource.data?.counts" />
    </template>
    <template #default="{ rows }">
      <HomeTable
        :columns="columns"
        :rows="rows"
        :rowRoute="linkedRecordRoute"
        :onRowClick="openUnlinkedTask"
      >
        <template #actions="{ row }">
          <div class="flex justify-end" @click.stop.prevent>
            <FollowUpActions :task="row" @change="refreshHome" />
          </div>
        </template>
      </HomeTable>
    </template>
  </HomeWidget>
</template>
<script setup>
import FollowUpActions from '@/components/FollowUp/FollowUpActions.vue'
import HomeTable from '@/components/Home/HomeTable.vue'
import HomeTabs from '@/components/Home/HomeTabs.vue'
import HomeWidget from '@/components/Home/HomeWidget.vue'
import { homeColumns } from '@/components/Home/columns'
import { refreshHome, useTabbedHomeWidget } from '@/composables/homeWidget'
import { getDoctypeRoute } from '@/utils/doctypeRoutes'
import { taskRecordRoute } from '@/utils/home'
import { onRecordDialogWrite } from '@/utils/recordDialog'
import { ref } from 'vue'
import { useRouter } from 'vue-router'

// Declared so Home's `config` does not fall through to HomeWidget and show the doctype setting
defineProps({ config: { type: Object, default: null } })

const router = useRouter()

const tabs = [
  { label: __('All'), value: 'all' },
  { label: __('Due'), value: 'due' },
  { label: __('Upcoming'), value: 'upcoming' },
  { label: __('Unlinked'), value: 'unlinked' },
]

const emptyText = {
  all: __('No open tasks. You are all caught up.'),
  due: __('Nothing due today. You are all caught up.'),
  upcoming: __('Nothing due in the next 7 days.'),
  unlinked: __('No tasks outside your leads and deals.'),
}

const columns = [
  homeColumns.taskStatus(),
  homeColumns.task(),
  homeColumns.taskRecord(),
  homeColumns.priority(),
  homeColumns.dueDate(true),
  { key: 'actions', label: '', width: '3.5rem' },
]

const tab = ref('all')

const resource = useTabbedHomeWidget('tasks', tab)

function linkedRecordRoute(task) {
  return task.reference_docname ? taskRecordRoute(task) : null
}

// an unlinked task opens in its dialog, over Home
function openUnlinkedTask(task) {
  if (task.reference_docname) return
  router.push(getDoctypeRoute('CRM Task', task.name))
}

onRecordDialogWrite('CRM Task', refreshHome)
</script>
