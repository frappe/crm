<template>
  <BottomSheet
    v-if="isPhone"
    v-model:open="show"
    :title="heading"
    :dismissible="doctype !== 'FCRM Note'"
  >
    <div class="flex flex-col gap-4 px-4 pb-8">
      <div v-if="headerItems.length" class="flex justify-end gap-2">
        <CustomActions :actions="headerItems" :close="() => (show = false)" />
      </div>
      <FieldLayout
        v-if="layout.data"
        :tabs="layout.data"
        :data="doc"
        :doctype="doctype"
        :docname="docname"
      />
      <ErrorMessage v-if="error" :message="__(error)" />
      <div class="flex gap-2 pt-2">
        <Button
          class="flex-1"
          size="lg"
          :label="__('Cancel')"
          @click="show = false"
        />
        <Button
          class="flex-1"
          size="lg"
          variant="solid"
          :label="editMode ? __('Update') : __('Create')"
          :loading="editMode ? document.save.loading : _create.loading"
          @click="submit"
        />
      </div>
    </div>
  </BottomSheet>
  <Dialog
    v-else
    v-model:open="show"
    :size="doctype === 'FCRM Note' ? '2xl' : 'xl'"
    :dismissible="doctype !== 'FCRM Note'"
    bare
  >
    <template #default>
      <div
        class="bg-surface-elevation-2 px-4 pb-6 pt-5 sm:px-6"
        @keydown.meta.enter.capture.prevent.stop="submit"
        @keydown.ctrl.enter.capture.prevent.stop="submit"
      >
        <div class="mb-5 flex items-center justify-between">
          <div class="flex gap-2 items-center">
            <Dialog.Title as-child>
              <h3 class="text-3xl-semibold leading-6 text-ink-gray-9">
                {{
                  editMode
                    ? __('Edit {0}', [__(doctypeTitle || doctype)])
                    : __('Create {0}', [__(doctypeTitle || doctype)])
                }}
              </h3>
            </Dialog.Title>
          </div>
          <div class="flex flex-1 items-center justify-end gap-1">
            <CustomActions
              v-if="headerItems.length"
              :actions="headerItems"
              :close="() => (show = false)"
            />
            <Button
              v-if="isManager() && !isMobileView"
              variant="ghost"
              class="w-7"
              :tooltip="__('Edit Fields Layout')"
              :icon="EditIcon"
              @click="openQuickEntryModal"
            />
            <Dialog.Close as-child>
              <Button
                :aria-label="__('Close')"
                variant="ghost"
                class="w-7"
                icon="lucide-x"
              />
            </Dialog.Close>
          </div>
        </div>
        <div>
          <FieldLayout
            v-if="layout.data"
            :tabs="layout.data"
            :data="doc"
            :doctype="doctype"
            :docname="docname"
          />
          <ErrorMessage v-if="error" class="mt-4" :message="__(error)" />
        </div>
      </div>
      <div class="px-4 pb-7 pt-4 sm:px-6">
        <div class="flex flex-row-reverse gap-2">
          <Button
            variant="solid"
            :label="editMode ? __('Update') : __('Create')"
            :loading="editMode ? document.save.loading : create.loading"
            @click="submit"
          />
        </div>
      </div>
    </template>
  </Dialog>
</template>

<script setup>
import EditIcon from '@/components/Icons/EditIcon.vue'
import FieldLayout from '@/components/FieldLayout/FieldLayout.vue'
import CustomActions from '@/components/CustomActions.vue'
import { fieldsToFill } from '@/utils/fieldTransforms'
import { useDocument } from '@/data/document'
import { getHeaderItems } from '@/data/scriptSettings'
import { globalStore } from '@/stores/global'
import { usersStore } from '@/stores/users'
import { showQuickEntryModal, quickEntryProps } from '@/composables/modals'
import { isMobileView } from '@/composables/settings'
import { isPhone, useBackClose } from '@/composables/phone'
import { setupCustomizations } from '@/utils'
import { BottomSheet, Dialog, call, createResource, toast } from 'frappe-ui'
import { ref, computed, watch, nextTick, onMounted } from 'vue'
import { useRouter } from 'vue-router'

const props = defineProps({
  doctypeTitle: { type: String, default: '' },
  doctype: { type: String, default: '' },
  docname: { type: String, default: '' },
  defaults: { type: Object, default: () => ({}) },
})

const show = defineModel({ type: Boolean })

useBackClose(
  () => isPhone.value && show.value,
  () => (show.value = false),
)

const emit = defineEmits(['afterInsert', 'afterUpdate'])

const router = useRouter()

const { isManager } = usersStore()
const { $dialog, $socket } = globalStore()

const {
  document,
  scripts,
  triggerOnRender,
  triggerOnBeforeCreate,
  markMissingRequired,
} = useDocument(props.doctype, props.docname || null)

// a closed sheet's required marks go with it
watch(show, (open) => open || (document.missingRequired = null))

const doc = computed(() => document.doc || {})
const headerItems = computed(() => getHeaderItems(document))

const layout = createResource({
  url: 'crm.fcrm.doctype.crm_fields_layout.crm_fields_layout.get_fields_layout',
  cache: ['Quick Entry', props.doctype],
  params: { doctype: props.doctype, type: 'Quick Entry' },
  auto: true,
})

const error = ref(null)
const editMode = computed(() => Boolean(document.doc?.name))
const heading = computed(() => {
  const title = __(props.doctypeTitle || props.doctype)
  return editMode.value ? __('Edit {0}', [title]) : __('Create {0}', [title])
})

const _create = createResource({
  url: 'frappe.client.insert',
  onSuccess: (d) => {
    document.doc = {}
    emit('afterInsert', d)
    show.value = false
  },
  onError: (err) => {
    if (err.exc_type == 'MandatoryError') {
      const fieldName = err.messages
        .map((msg) => {
          let arr = msg.split(': ')
          return arr[arr.length - 1].trim()
        })
        .join(', ')
      error.value = __('Mandatory field error: {0}', [fieldName])
      return
    }
    error.value = err.messages?.[0] || __('Could not create document')
  },
})

async function create() {
  await triggerOnBeforeCreate?.()
  if (hasMissingRequired()) return

  _create.submit({
    doc: {
      doctype: props.doctype,
      ...document.doc,
    },
  })
}

function hasMissingRequired() {
  const missing = markMissingRequired(
    fieldsToFill(layout.data || [], doc.value),
  )
  if (missing.length)
    error.value = __('Mandatory fields required: {0}', [missing.join(', ')])
  return missing.length > 0
}

function update() {
  // frappe-ui skips saving an unchanged doc without calling back, so handle it here
  if (!document.isDirty) {
    toast.info(__('Nothing to update'))
    show.value = false
    return
  }
  document.save.submit(null, {
    onSuccess: (d) => {
      emit('afterUpdate', d)
      show.value = false
    },
    onError: (err) => {
      error.value = err.messages?.[0] || __('Could not update document')
    },
  })
}

async function submit() {
  // editors save their text on blur, so blur first when saving from the keyboard
  window.document.activeElement?.blur()
  await nextTick()
  if (editMode.value) update()
  else create()
}

function openQuickEntryModal() {
  showQuickEntryModal.value = true
  quickEntryProps.value = { doctype: props.doctype }
  nextTick(() => (show.value = false))
}

watch(
  () => document.doc,
  async (_doc) => {
    if (scripts.data?.length) {
      setupCustomizations(scripts.data, {
        doc: _doc,
        $dialog,
        $socket,
        router,
        call,
      })
    }
  },
  { once: true },
)

onMounted(async () => {
  document.doc = {
    ...document.doc,
    ...props.defaults,
  }
  await triggerOnRender()
})
</script>
