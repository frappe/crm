<!-- The list page's header at phone width: the doctype, a ⋯ sheet with Select and the page's options, and Create. -->
<template>
  <LayoutHeader>
    <template #left-header>
      <router-link
        :to="route"
        class="truncate text-lg-medium text-ink-gray-9 focus:outline-none focus-visible:ring-2 focus-visible:ring-outline-gray-3"
      >
        {{ label }}
      </router-link>
    </template>
    <template #right-header>
      <DropdownSheet v-if="options.length" :options="options" :title="label">
        <Button
          variant="ghost"
          icon="lucide-ellipsis"
          :aria-label="__('More Options')"
        />
      </DropdownSheet>
      <Button
        v-if="canCreate"
        variant="solid"
        icon="lucide-plus"
        :aria-label="__('Create')"
        @click="emit('create')"
      />
    </template>
  </LayoutHeader>
</template>

<script setup>
import DropdownSheet from '@/components/DropdownSheet.vue'
import LayoutHeader from '@/components/LayoutHeader.vue'
import { getHeaderActionGroups } from '@/utils/pageExtensions'
import { getBreakdownOption } from '@/utils/groupSummary'
import { computed } from 'vue'
import { useRouter } from 'vue-router'

const props = defineProps({
  doctype: { type: String, required: true },
  label: { type: String, required: true },
  route: { type: [Object, String], required: true },
  canCreate: { type: Boolean, default: false },
  // Select and Export work on rows, so a Kanban view leaves them out
  viewType: { type: String, required: true },
  // the page's own options (Open in Desk)
  pageOptions: { type: Array, default: () => [] },
  // the list script's switches as menu items (utils/listSwitches)
  switchOptions: { type: Array, default: () => [] },
  // a list script's custom list actions, as CustomActions takes them
  customActions: { type: Array, default: () => [] },
  // get_list_view's permissions: export and import
  permissions: { type: Object, default: () => ({}) },
})

const emit = defineEmits(['create', 'select', 'export', 'breakdown'])

const router = useRouter()

const options = computed(() => {
  const list = []
  const hasRows = props.viewType !== 'kanban'
  if (hasRows) {
    list.push({
      label: __('Select'),
      icon: 'lucide-square-check',
      onClick: () => emit('select'),
    })
  }
  if (props.viewType === 'list') {
    list.push(getBreakdownOption(() => emit('breakdown')))
  }
  if (hasRows && props.permissions.export) {
    list.push({
      label: __('Export'),
      icon: 'lucide-download',
      onClick: () => emit('export'),
    })
  }
  if (props.permissions.import) {
    list.push({
      label: __('Import'),
      icon: 'lucide-upload',
      onClick: () =>
        router.push({
          name: 'NewDataImport',
          params: { doctype: props.doctype },
        }),
    })
  }
  const groups = [
    { group: '', hideLabel: true, options: props.switchOptions },
    { group: '', hideLabel: true, options: list },
  ]
  groups.push(...getHeaderActionGroups(props.customActions))
  groups.push({ group: '', hideLabel: true, options: props.pageOptions })
  return groups.filter((group) => group.options.length)
})
</script>
