<template>
  <div class="flex h-full min-h-0 flex-col">
    <div
      v-if="!flat"
      class="flex shrink-0 items-center justify-between py-3 text-lg-medium sm:pb-4 sm:pt-8"
    >
      <div class="flex h-8 items-center text-2xl-semibold text-ink-gray-8">
        {{ __('Data') }}
        <Badge
          v-if="document.isDirty"
          class="ml-3"
          :label="__('Not Saved')"
          theme="amber"
        />
      </div>
      <div class="flex gap-1">
        <Button
          v-if="isManager() && !isMobileView"
          :tooltip="__('Edit Fields Layout')"
          :icon="EditIcon"
          @click="showDataFieldsModal = true"
        />
        <Button
          label="Save"
          :disabled="!document.isDirty || document.enriching"
          variant="solid"
          :loading="document.save.loading"
          @click="saveChanges"
        />
      </div>
    </div>
    <component
      :is="flat ? ScrollArea : FadedScrollableDiv"
      v-bind="scrollBox"
      :data-record-scroll="flat || undefined"
    >
      <!-- what scrolls with the fields, above them -->
      <slot name="before" />
      <!-- a flat page keeps a cached record on screen while it reloads -->
      <div
        v-if="document.get.loading && !(flat && document.doc)"
        class="flex flex-1 flex-col items-center justify-center gap-3 text-2xl-medium text-ink-gray-6"
      >
        <LoadingIndicator class="h-6 w-6" />
        <span>{{ __('Loading...') }}</span>
      </div>
      <!-- The record reloads when enrichment finishes, so edits made mid-run would be lost. -->
      <div
        v-else
        :class="{ 'pb-8': !flat, 'opacity-60': document.enriching }"
        :inert="document.enriching"
      >
        <FieldLayout
          v-if="tabs.data"
          v-model:tabName="fieldLayoutTabName"
          :tabs="tabs.data"
          :data="document.doc"
          :doctype="doctype"
          :flat="flat"
        />
      </div>
    </component>
  </div>
  <DataFieldsModal
    v-if="showDataFieldsModal"
    v-model="showDataFieldsModal"
    :doctype="doctype"
    @reload="
      () => {
        tabs.reload()
        document.reload()
      }
    "
  />
</template>

<script setup>
import EditIcon from '@/components/Icons/EditIcon.vue'
import DataFieldsModal from '@/components/Modals/DataFieldsModal.vue'
import FieldLayout from '@/components/FieldLayout/FieldLayout.vue'
import FadedScrollableDiv from '@/components/FadedScrollableDiv.vue'
import { Badge, ScrollArea, createResource } from 'frappe-ui'
import LoadingIndicator from '@/components/Icons/LoadingIndicator.vue'
import { usersStore } from '@/stores/users'
import { useDocument } from '@/data/document'
import { provideEnrichedFieldnames } from '@/data/enrichedFields'
import { isMobileView } from '@/composables/settings'
import { ref, watch, getCurrentInstance, computed } from 'vue'

const props = defineProps({
  doctype: { type: String, required: true },
  docname: { type: String, required: true },
  /** The generic record page's Details: no heading, Save or card; its header saves. */
  flat: { type: Boolean, default: false },
})

const scrollBox = computed(() =>
  props.flat
    ? {
        class: 'min-h-0 flex-1',
        viewportClass: '[&>div]:flex [&>div]:min-h-full [&>div]:flex-col',
      }
    : { class: 'flex min-h-0 flex-1 flex-col overflow-y-auto' },
)

const emit = defineEmits(['beforeSave', 'afterSave'])
const fieldLayoutTabName = defineModel('fieldLayoutTabName', {
  type: String,
  default: '',
})

const { isManager } = usersStore()

const instance = getCurrentInstance()
const attrs = instance?.vnode?.props ?? {}

const showDataFieldsModal = ref(false)

const { document } = useDocument(props.doctype, props.docname)

// For the enriched-field icon on each field below.
provideEnrichedFieldnames(props.doctype, props.docname)

const fieldLayoutTabStorageKey = computed(
  () => `fieldLayoutTab:${props.doctype}:${props.docname}`,
)

watch(
  fieldLayoutTabStorageKey,
  (key) => {
    const tabName = sessionStorage.getItem(key)
    if (tabName && fieldLayoutTabName.value !== tabName) {
      fieldLayoutTabName.value = tabName
    }
  },
  { immediate: true },
)

watch(fieldLayoutTabName, (tabName) => {
  if (tabName) {
    sessionStorage.setItem(fieldLayoutTabStorageKey.value, tabName)
  } else {
    sessionStorage.removeItem(fieldLayoutTabStorageKey.value)
  }
})

const tabs = createResource({
  url: 'crm.fcrm.doctype.crm_fields_layout.crm_fields_layout.get_fields_layout',
  cache: ['DataFields', props.doctype],
  params: { doctype: props.doctype, type: 'Data Fields' },
  auto: true,
})

function saveChanges() {
  // An enrichment run saves this doc itself; saving now would collide.
  if (!document.isDirty || document.enriching) return

  const updatedDoc = { ...document.doc }
  const oldDoc = { ...document.originalDoc }

  const changes = Object.keys(updatedDoc).reduce((acc, key) => {
    if (JSON.stringify(updatedDoc[key]) !== JSON.stringify(oldDoc[key])) {
      acc[key] = updatedDoc[key]
    }
    return acc
  }, {})

  const hasListener = attrs['onBeforeSave'] !== undefined

  if (hasListener) {
    emit('beforeSave', changes)
  } else {
    document.save.submit(null, {
      onSuccess: () => emit('afterSave', changes),
    })
  }
}

watch(
  () => document.doc,
  (newValue, oldValue) => {
    if (!oldValue) return
    if (newValue && oldValue) {
      const isDirty =
        JSON.stringify(newValue) !== JSON.stringify(document.originalDoc)
      document.isDirty = isDirty
      if (isDirty) {
        document.save.loading = false
      }
    }
  },
  { deep: true },
)
</script>
