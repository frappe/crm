<template>
  <BottomSheet
    v-if="isPhone"
    v-model:open="show"
    :title="__('Editing Row {0}', [index + 1])"
  >
    <div class="flex flex-col gap-4 px-4 pb-8">
      <FieldLayout
        v-if="tabs.data"
        :tabs="tabs.data"
        :data="data"
        :doctype="doctype"
        :isGridRow="true"
      />
      <div class="flex gap-2 pt-2">
        <Button
          v-if="canDelete"
          size="lg"
          theme="red"
          variant="subtle"
          icon="lucide-trash-2"
          :aria-label="__('Delete row')"
          @click="emit('delete')"
        />
        <Button
          class="flex-1"
          size="lg"
          variant="solid"
          :label="__('Done')"
          @click="show = false"
        />
      </div>
    </div>
  </BottomSheet>
  <Dialog v-else v-model:open="show" :size="'4xl'" bare>
    <template #default>
      <div class="bg-surface-elevation-2 px-4 pb-6 pt-5 sm:px-6">
        <div class="mb-5 flex items-center justify-between">
          <div>
            <Dialog.Title as-child>
              <h3 class="text-3xl-semibold leading-6 text-ink-gray-9">
                {{ __('Editing Row {0}', [index + 1]) }}
              </h3>
            </Dialog.Title>
          </div>
          <div class="flex items-center gap-1">
            <Button
              v-if="isManager()"
              :tooltip="__('Edit Fields Layout')"
              variant="ghost"
              class="w-7"
              :icon="EditIcon"
              @click="openGridRowFieldsModal"
            />
            <Dialog.Close as-child>
              <Button
                :aria-label="__('Close')"
                icon="lucide-x"
                variant="ghost"
                class="w-7"
              />
            </Dialog.Close>
          </div>
        </div>
        <div>
          <FieldLayout
            v-if="tabs.data"
            :tabs="tabs.data"
            :data="data"
            :doctype="doctype"
            :isGridRow="true"
          />
        </div>
      </div>
    </template>
  </Dialog>
</template>

<script setup>
import EditIcon from '@/components/Icons/EditIcon.vue'
import FieldLayout from '@/components/FieldLayout/FieldLayout.vue'
import { usersStore } from '@/stores/users'
import { isPhone, providePhonePickers, useBackClose } from '@/composables/phone'
import { BottomSheet, Dialog, createResource } from 'frappe-ui'
import { nextTick, provide } from 'vue'

const props = defineProps({
  index: { type: Number, default: 0 },
  data: { type: Object, default: () => ({}) },
  doctype: { type: String, default: '' },
  parentDoctype: { type: String, default: '' },
  parentFieldname: { type: String, default: '' },
  /** The phone sheet offers Delete row. */
  canDelete: { type: Boolean, default: false },
})

const emit = defineEmits(['delete'])

const { isManager } = usersStore()

provide('parentFieldname', props.parentFieldname)
providePhonePickers()

const show = defineModel({ type: Boolean })
const showGridRowFieldsModal = defineModel('showGridRowFieldsModal', {
  type: Boolean,
})

useBackClose(
  () => isPhone.value && show.value,
  () => (show.value = false),
)

const tabs = createResource({
  url: 'crm.fcrm.doctype.crm_fields_layout.crm_fields_layout.get_fields_layout',
  cache: ['Grid Row', props.doctype, props.parentDoctype],
  params: {
    doctype: props.doctype,
    type: 'Grid Row',
    parent_doctype: props.parentDoctype,
  },
  auto: true,
})

function openGridRowFieldsModal() {
  showGridRowFieldsModal.value = true
  nextTick(() => (show.value = false))
}
</script>
