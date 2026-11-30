<template>
  <BottomSheet v-if="isPhone" v-model:open="show" :title="phoneText.title">
    <div class="flex flex-col gap-5 px-4 pb-8">
      <p class="text-center text-p-base text-ink-gray-6">
        {{ phoneText.message }}
      </p>
      <LinkedDocsListView
        v-if="linkedDocs?.length > 0 && !confirmDeleteInfo.show"
        class="!w-full"
        :rows="linkedDocs"
        :columns="phoneColumns"
        :linkedDocsResource="linkedDocsResource"
        :unlinkLinkedDoc="unlinkLinkedDoc"
        @selectionsChanged="
          (selections) => viewControls.updateSelections(selections)
        "
      />
      <div class="flex flex-col gap-2">
        <template v-if="confirmDeleteInfo.show">
          <Button
            size="lg"
            variant="solid"
            theme="red"
            :label="confirmDeleteInfo.title"
            @click="removeDocLinks()"
          />
          <Button size="lg" :label="__('Cancel')" @click="cancel()" />
        </template>
        <template v-else-if="linkedDocs?.length > 0">
          <Button
            size="lg"
            variant="solid"
            theme="red"
            icon-left="lucide-trash-2"
            :label="
              viewControls?.selections?.length == 0
                ? __('Delete All')
                : __('Delete {0} Item(s)', [viewControls?.selections?.length])
            "
            @click="confirmDelete()"
          />
          <Button
            size="lg"
            icon-left="lucide-unlock"
            :label="
              viewControls?.selections?.length == 0
                ? __('Unlink All')
                : __('Unlink {0} Item(s)', [viewControls?.selections?.length])
            "
            @click="confirmUnlink()"
          />
        </template>
        <template v-else>
          <Button
            size="lg"
            variant="solid"
            theme="red"
            :label="__('Delete')"
            @click="deleteDoc()"
          />
          <Button size="lg" :label="__('Cancel')" @click="show = false" />
        </template>
      </div>
    </div>
  </BottomSheet>
  <Dialog v-else v-model:open="show" :size="'xl'" bare>
    <template #default>
      <div
        v-if="!confirmDeleteInfo.show"
        class="bg-surface-elevation-2 px-4 pb-6 pt-5 sm:px-6"
      >
        <div class="mb-6 flex items-center justify-between">
          <div>
            <Dialog.Title as-child>
              <h3 class="text-3xl-semibold leading-6 text-ink-gray-9">
                {{
                  linkedDocs?.length == 0
                    ? __('Delete')
                    : __('Delete or unlink linked documents')
                }}
              </h3>
            </Dialog.Title>
          </div>
          <div class="flex items-center gap-1">
            <Dialog.Close as-child>
              <Button
                :aria-label="__('Close')"
                variant="ghost"
                icon="lucide-x"
              />
            </Dialog.Close>
          </div>
        </div>
        <div>
          <div v-if="linkedDocs?.length > 0">
            <span class="text-ink-gray-5 text-base">
              {{
                __(
                  'Delete or unlink these linked documents before deleting this document',
                )
              }}
            </span>
            <LinkedDocsListView
              class="mt-4"
              :rows="linkedDocs"
              :columns="[
                {
                  label: 'Document',
                  key: 'title',
                  width: '19rem',
                },
                {
                  label: 'Master',
                  key: 'reference_doctype',
                  width: '12rem',
                },
              ]"
              :linkedDocsResource="linkedDocsResource"
              :unlinkLinkedDoc="unlinkLinkedDoc"
              @selectionsChanged="
                (selections) => viewControls.updateSelections(selections)
              "
            />
          </div>
          <div v-if="linkedDocs?.length == 0" class="text-ink-gray-5 text-base">
            {{
              __('Are you sure you want to delete {0} - {1}?', [
                props.doctype,
                props.docname,
              ])
            }}
          </div>
        </div>
      </div>
      <div v-if="!confirmDeleteInfo.show" class="px-4 pb-7 pt-0 sm:px-6">
        <div class="flex flex-row-reverse gap-2">
          <Button
            v-if="linkedDocs?.length > 0"
            :label="
              viewControls?.selections?.length == 0
                ? __('Delete All')
                : __('Delete {0} Item(s)', [viewControls?.selections?.length])
            "
            theme="red"
            variant="solid"
            icon-left="lucide-trash-2"
            @click="confirmDelete()"
          />
          <Button
            v-if="linkedDocs?.length > 0"
            :label="
              viewControls?.selections?.length == 0
                ? __('Unlink All')
                : __('Unlink {0} Item(s)', [viewControls?.selections?.length])
            "
            variant="subtle"
            theme="gray"
            icon-left="lucide-unlock"
            @click="confirmUnlink()"
          />
          <Button
            v-if="linkedDocs?.length == 0"
            variant="solid"
            icon-left="lucide-trash-2"
            :label="__('Delete')"
            :loading="isDealCreating"
            theme="red"
            @click="deleteDoc()"
          />
        </div>
      </div>
      <div
        v-if="confirmDeleteInfo.show"
        class="bg-surface-elevation-2 px-4 pb-6 pt-5 sm:px-6"
      >
        <div class="mb-6 flex items-center justify-between">
          <div>
            <Dialog.Title as-child>
              <h3 class="text-3xl-semibold leading-6 text-ink-gray-9">
                {{ confirmDeleteInfo.title }}
              </h3>
            </Dialog.Title>
          </div>
          <div class="flex items-center gap-1">
            <Dialog.Close as-child>
              <Button
                :aria-label="__('Close')"
                variant="ghost"
                icon="lucide-x"
              />
            </Dialog.Close>
          </div>
        </div>
        <div class="text-ink-gray-5 text-base">
          {{ confirmDeleteInfo.message }}
        </div>
        <div class="flex justify-end gap-2 mt-6">
          <Button variant="ghost" @click="cancel()">
            {{ __('Cancel') }}
          </Button>
          <Button
            variant="solid"
            :label="confirmDeleteInfo.title"
            theme="red"
            @click="removeDocLinks()"
          />
        </div>
      </div>
    </template>
  </Dialog>
</template>

<script setup>
import { isPhone, useBackClose } from '@/composables/phone'
import { BottomSheet, Dialog, createResource, call, toast } from 'frappe-ui'
import { useRouter } from 'vue-router'
import { computed, ref } from 'vue'
import { withRecipientConfirmation } from '@/utils/whatsappRecipient'
import {
  markDocumentAsDeleted,
  unmarkDocumentAsDeleted,
  expireDeletionMarker,
} from '@/data/document'

const show = defineModel({ type: Boolean })
const router = useRouter()

useBackClose(
  () => isPhone.value && show.value,
  () => (show.value = false),
)

const props = defineProps({
  // the list route name to open after the delete; `route` for any other route
  name: { type: String, default: null },
  route: { type: Object, default: null },
  doctype: { type: String, required: true },
  docname: { type: String, required: true },
  title: { type: String, default: null },
  reload: { type: Function, default: null },
})
const viewControls = ref({
  selections: [],
  updateSelections: (selections) => {
    viewControls.value.selections = Array.from(selections || [])
  },
})

const confirmDeleteInfo = ref({
  show: false,
  title: '',
})

const linkedDocsResource = createResource({
  url: 'crm.api.record.get_linked_records',
  method: 'GET',
  params: {
    doctype: props.doctype,
    name: props.docname,
  },
  auto: true,
  validate(params) {
    if (!params?.doctype || !params?.name) {
      return false
    }
  },
})

const linkedDocs = computed(() => {
  return (
    linkedDocsResource.data?.map((doc) => ({
      id: doc.reference_docname,
      ...doc,
    })) || []
  )
})

// shares of the sheet's width, so the list fits a phone without scrolling sideways
const phoneColumns = [
  { label: __('Document'), key: 'title', width: 'minmax(0, 2fr)' },
  { label: __('Master'), key: 'reference_doctype', width: 'minmax(0, 1fr)' },
]

// a phone's sheet shows one step at a time, titled like the desktop step
const phoneText = computed(() => {
  if (confirmDeleteInfo.value.show) return confirmDeleteInfo.value
  if (linkedDocs.value.length)
    return {
      title: __('Delete or unlink linked documents'),
      message: __(
        'Delete or unlink these linked documents before deleting this document',
      ),
    }
  return {
    title: __('Delete'),
    message: __('Are you sure you want to delete {0} - {1}?', [
      props.doctype,
      props.docname,
    ]),
  }
})

const cancel = () => {
  confirmDeleteInfo.value.show = false
  viewControls.value.updateSelections([])
}

const unlinkLinkedDoc = (doc) => {
  let selectedDocs = []
  if (viewControls.value.selections.length > 0) {
    Array.from(viewControls.value.selections).forEach((selection) => {
      const docData = linkedDocs.value.find((d) => d.id == selection)
      selectedDocs.push({
        doctype: docData.reference_doctype,
        docname: docData.reference_docname,
      })
    })
  } else {
    selectedDocs = linkedDocs.value.map((doc) => ({
      doctype: doc.reference_doctype,
      docname: doc.reference_docname,
    }))
  }

  withRecipientConfirmation((confirm) =>
    call('crm.api.record.unlink_records', {
      records: selectedDocs,
      remove_contact: props.doctype == 'Contact',
      delete: doc.delete,
      ...confirm,
    }),
  ).then((removed) => {
    if (!removed) return
    linkedDocsResource.reload()
    confirmDeleteInfo.value = {
      show: false,
      title: '',
    }
  })
}

const confirmDelete = () => {
  const items =
    viewControls.value.selections.length == 0
      ? 'all'
      : viewControls.value.selections.length
  confirmDeleteInfo.value = {
    show: true,
    title: __('Delete Linked Item'),
    message: __('Are you sure you want to delete {0} linked item(s)?', [items]),
    delete: true,
  }
}

const confirmUnlink = () => {
  const items =
    viewControls.value.selections.length == 0
      ? 'all'
      : viewControls.value.selections.length
  confirmDeleteInfo.value = {
    show: true,
    title: __('Unlink Linked Item'),
    message: __('Are you sure you want to unlink {0} linked item(s)?', [items]),
    delete: false,
  }
}

const removeDocLinks = () => {
  unlinkLinkedDoc({
    reference_doctype: props.doctype,
    reference_docname: props.docname,
    delete: confirmDeleteInfo.value.delete,
  })
  viewControls.value.updateSelections([])
}

const deleteDoc = async () => {
  // Mark before the request starts: the backend's delete_doc fires a
  // realtime doc_update event that can reach the still-mounted document
  // resource before this awaited call resolves on the frontend.
  markDocumentAsDeleted(props.doctype, props.docname)
  try {
    await call('frappe.client.delete', {
      doctype: props.doctype,
      name: props.docname,
    })
  } catch (err) {
    unmarkDocumentAsDeleted(props.doctype, props.docname)
    throw err
  }
  expireDeletionMarker(props.doctype, props.docname)
  const label = props.title
    ? `${props.docname} (${props.title})`
    : props.docname
  toast.success(__('{0} deleted successfully', [label]))
  show.value = false
  router.push(props.route || { name: props.name })
  props?.reload?.()
}
</script>
