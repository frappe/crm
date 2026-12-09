<!-- A record's Quick Entry form in a dialog (a bottom sheet on a phone): Create, or Edit.
     `routed`: the record's own address holds it open (utils/recordDialog). Its record
     script's header buttons sit in the footer, its menus, quick actions and Delete in ⋯
     (utils/recordDialogActions). A script `body` draws in place of the form until Edit. -->
<template>
  <FormSheet
    v-if="isPhone"
    v-model:open="open"
    :title="heading"
    :closeOnBack="!routed"
    :submitLabel="editMode ? __('Update') : __('Create')"
    :loading="editMode ? document.save.loading : _create.loading"
    :cancel="editing ? cancelEdit : null"
    @submit="submit"
  >
    <template v-if="bodyHeader.primary || actions.menu.length" #title-end>
      <Button
        v-if="bodyHeader.primary"
        :label="bodyHeader.primary.label"
        :iconLeft="bodyHeader.primary.icon"
        @click="bodyHeader.primary.onClick"
      />
      <DropdownSheet
        v-if="actions.menu.length"
        :options="actions.menu"
        :title="__('Actions')"
      >
        <Button icon="lucide-ellipsis" :aria-label="__('More actions')" />
      </DropdownSheet>
    </template>
    <component :is="body.component" v-if="showBody" v-bind="bodyProps" />
    <template v-else>
      <FieldLayout
        v-if="layout.data"
        :tabs="layout.data"
        :data="doc"
        :doctype="doctype"
        :docname="docname"
      />
      <ErrorMessage v-if="error" :message="__(error)" />
    </template>
    <template v-if="showBody" #actions><span class="hidden" /></template>
  </FormSheet>
  <Dialog
    v-else
    v-model:open="open"
    :size="doctype === 'FCRM Note' ? '2xl' : 'xl'"
    bare
  >
    <template #default>
      <div
        class="bg-surface-elevation-2 px-4 pb-6 pt-5 sm:px-6"
        @keydown.meta.enter.capture.prevent.stop="submit"
        @keydown.ctrl.enter.capture.prevent.stop="submit"
      >
        <div class="mb-5 flex items-center justify-between gap-2">
          <Dialog.Title as-child>
            <h3 class="text-3xl-semibold leading-6 text-ink-gray-9">
              {{ heading }}
            </h3>
          </Dialog.Title>
          <div class="flex flex-1 items-center justify-end gap-1">
            <Button
              v-if="bodyHeader.primary"
              :label="bodyHeader.primary.label"
              :iconLeft="bodyHeader.primary.icon"
              @click="bodyHeader.primary.onClick"
            />
            <Dropdown v-if="actions.menu.length" :options="actions.menu">
              <Button
                variant="ghost"
                class="w-7"
                icon="lucide-ellipsis"
                :aria-label="__('More actions')"
              />
            </Dropdown>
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
        <component :is="body.component" v-if="showBody" v-bind="bodyProps" />
        <div v-else>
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
      <div
        v-if="!showBody || actions.footer.length"
        class="flex items-center gap-2 px-4 pb-7 pt-4 sm:px-6"
      >
        <template v-for="item in actions.footer" :key="item.label">
          <component
            :is="item.component"
            v-if="item.component"
            v-bind="item.props"
          />
          <Button
            v-else
            variant="ghost"
            :label="item.label"
            :iconRight="item.icon"
            :disabled="Boolean(item.disabled)"
            @click="item.onClick(closeNow)"
          />
        </template>
        <Button
          v-if="editing"
          class="ml-auto"
          :label="__('Cancel')"
          @click="cancelEdit"
        />
        <Button
          v-if="!showBody"
          :class="{ 'ml-auto': !editing }"
          variant="solid"
          :label="editMode ? __('Update') : __('Create')"
          :loading="editMode ? document.save.loading : _create.loading"
          @click="submit"
        />
      </div>
    </template>
  </Dialog>
</template>

<script setup>
import FieldLayout from '@/components/FieldLayout/FieldLayout.vue'
import DropdownSheet from '@/components/DropdownSheet.vue'
import FormSheet from '@/components/FormSheet.vue'
import { fieldsToFill } from '@/utils/fieldTransforms'
import { deleteDocument, useDocument } from '@/data/document'
import { getHeaderItems } from '@/data/scriptSettings'
import { globalStore } from '@/stores/global'
import { usersStore } from '@/stores/users'
import { showQuickEntryModal, quickEntryProps } from '@/composables/modals'
import { isMobileView } from '@/composables/settings'
import { isPhone } from '@/composables/phone'
import { copyToClipboard, setupCustomizations } from '@/utils'
import { confirmDiscard, createDialog } from '@/utils/dialogs'
import { getDoctypeRoute } from '@/utils/doctypeRoutes'
import { isDialogRecord } from '@/doctypes/views'
import {
  announceRecordDialogWrite,
  getOpenedRecord,
  openFullPage,
} from '@/utils/recordDialog'
import { getRecordBodyProps } from '@/utils/recordBody'
import { getRecordDialogActions } from '@/utils/recordDialogActions'
import { Dialog, Dropdown, call, createResource, toast } from 'frappe-ui'
import {
  ref,
  computed,
  shallowRef,
  watch,
  nextTick,
  onMounted,
  onBeforeUnmount,
} from 'vue'
import { useRouter } from 'vue-router'

const props = defineProps({
  doctypeTitle: { type: String, default: '' },
  doctype: { type: String, default: '' },
  docname: { type: String, default: '' },
  defaults: { type: Object, default: () => ({}) },
  /** The record's address holds the dialog open; its host closes it by leaving that address. */
  routed: { type: Boolean, default: false },
})

const show = defineModel({ type: Boolean })

const emit = defineEmits(['afterInsert', 'afterUpdate'])

const router = useRouter()

const { isManager } = usersStore()
const { $dialog, $socket } = globalStore()

const {
  document,
  permissions,
  scripts,
  triggerOnRender,
  triggerOnBeforeCreate,
  markMissingRequired,
  error: loadError,
} = useDocument(props.doctype, props.docname || null)

// a closed sheet's required marks go with it
watch(show, (open) => open || (document.missingRequired = null))
// a header action that opens another page, as Open Deal, leaves the dialog;
// a routed dialog's host closes it when its address is left
if (!props.routed) {
  watch(
    () => router.currentRoute.value.path,
    () => (show.value = false),
  )
}

const doc = computed(() => document.doc || {})
const title = computed(() => __(props.doctypeTitle || props.doctype))
const noun = computed(() => title.value.toLowerCase())

const layout = createResource({
  url: 'crm.fcrm.doctype.crm_fields_layout.crm_fields_layout.get_fields_layout',
  cache: ['Quick Entry', props.doctype],
  params: { doctype: props.doctype, type: 'Quick Entry' },
  auto: true,
})

const error = ref(null)
// a record's dialog is Edit while its record loads
const editMode = computed(() => Boolean(props.docname || document.doc?.name))
const heading = computed(() =>
  editMode.value
    ? __('Edit {0}', [title.value])
    : __('Create {0}', [title.value]),
)

// a record script's body draws in place of the form until Edit; it may give the
// header one primary action through setHeader
const body = computed(() => (editMode.value && document.body) || null)
const editing = ref(false)
const showBody = computed(
  () => Boolean(body.value?.component) && !editing.value,
)
const bodyHeader = shallowRef({})
const bodyProps = computed(() =>
  getRecordBodyProps(body.value, {
    doctype: props.doctype,
    name: props.docname,
    doc: doc.value,
    edit: startEdit,
    setHeader: (header) => (bodyHeader.value = header || {}),
  }),
)

function startEdit() {
  editing.value = true
}

async function cancelEdit() {
  if (document.isDirty && !(await confirmDiscard(noun.value))) return
  await document.reload()
  editing.value = false
}

const actions = computed(() =>
  getRecordDialogActions({
    headerItems: getHeaderItems(document),
    quickActions: editMode.value ? document.quickActions || [] : [],
    isPhone: isPhone.value,
    close: closeNow,
    first: showBody.value
      ? [
          {
            label: __('Edit {0}', [title.value]),
            icon: 'lucide-pencil',
            onClick: startEdit,
          },
        ]
      : [],
    groups: [
      [
        editMode.value && {
          label: __('Copy link'),
          icon: 'lucide-link',
          onClick: copyLink,
        },
        isManager() &&
          !isMobileView.value && {
            label: __('Edit fields layout'),
            icon: 'lucide-layout-panel-top',
            onClick: openQuickEntryModal,
          },
        props.routed && {
          label: __('Open full page'),
          icon: 'lucide-maximize-2',
          onClick: showFullPage,
        },
      ],
      [
        editMode.value &&
          permissions.data?.permissions?.delete && {
            label: __('Delete'),
            icon: 'lucide-trash-2',
            theme: 'red',
            onClick: confirmDelete,
          },
      ],
    ],
  }),
)

// closing with unsaved edits asks first; a routed dialog asks as its address is
// left. The record stays cached, so discarded edits are reloaded away.
let isLeaving = false
// a new record has edits once a field holds a value it did not open with
let openedWith = {}
const isDirty = () =>
  !isLeaving && (editMode.value ? Boolean(document.isDirty) : hasNewValues())

function hasNewValues() {
  return Object.entries(document.doc || {}).some(
    ([field, value]) =>
      !field.startsWith('__') &&
      hasContent(value) &&
      value !== openedWith[field],
  )
}

// an editor's empty paragraph, a 0 or a false is no content
function hasContent(value) {
  if (value == null || value === 0 || value === false) return false
  return (
    String(value)
      .replace(/<[^>]*>/g, '')
      .trim() !== ''
  )
}

const open = computed({
  get: () => show.value,
  set: (value) => (value ? (show.value = true) : requestClose()),
})

async function requestClose() {
  if (!props.routed && !(await mayLeave())) return
  closeNow()
}

function closeNow() {
  show.value = false
}

function isThisRecord(record) {
  return (
    record?.doctype === props.doctype &&
    String(record.name) === String(props.docname)
  )
}

async function mayLeave() {
  if (!isDirty()) return true
  if (!(await confirmDiscard(noun.value))) return false
  isLeaving = true
  if (editMode.value) document.reload()
  else document.doc = { __newDocument: true, doctype: props.doctype }
  return true
}

if (props.routed) {
  const removeGuard = router.beforeEach((to) =>
    isThisRecord(getOpenedRecord(to)) ? true : mayLeave(),
  )
  onBeforeUnmount(removeGuard)
  // a record that is gone or not permitted has its toast; its dialog goes
  watch(loadError, (failed) => failed && closeNow())
}

// the full page takes the record with any unsaved edits, so nothing is asked
function showFullPage(event) {
  // the guard runs after this tick, so the flag is set before it asks
  if (openFullPage(router, props.doctype, props.docname, event))
    isLeaving = true
}

function copyLink() {
  const { href } = router.resolve(getDoctypeRoute(props.doctype, props.docname))
  copyToClipboard(new URL(href, window.location.origin).href)
}

function confirmDelete() {
  createDialog({
    title: __('Delete this {0}?', [noun.value]),
    message: __('This cannot be undone.'),
    size: 'sm',
    // the delete closes the dialog by Back; an entry of the sheet's own would take that Back
    closeOnBack: false,
    actions: [
      { label: __('Cancel'), onClick: ({ close }) => close() },
      {
        label: __('Delete'),
        variant: 'solid',
        theme: 'red',
        onClick: async ({ close }) => {
          await deleteDocument(props.doctype, props.docname)
          close()
          toast.success(__('{0} deleted', [title.value]))
          announceRecordDialogWrite(props.doctype)
          isLeaving = true
          closeNow()
        },
      },
    ],
  })
}

const _create = createResource({
  url: 'frappe.client.insert',
  onSuccess: (d) => {
    document.doc = {}
    emit('afterInsert', d)
    showCreated(d)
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

// a record that opens in a dialog is created from where the user is: Open shows it
function showCreated(created) {
  if (!isDialogRecord(props.doctype) || !created?.name) return
  toast.success(__('{0} created', [title.value]), {
    action: {
      label: __('Open'),
      onClick: () => router.push(getDoctypeRoute(props.doctype, created.name)),
    },
  })
}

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
    afterUpdate()
    return
  }
  document.save.submit(null, {
    onSuccess: (d) => {
      emit('afterUpdate', d)
      announceRecordDialogWrite(props.doctype)
      afterUpdate()
    },
    onError: (err) => {
      error.value = err.messages?.[0] || __('Could not update document')
    },
  })
}

// a body's form goes back to the body; a form alone closes
function afterUpdate() {
  if (editing.value) editing.value = false
  else closeNow()
}

async function submit() {
  if (showBody.value) return
  // editors save their text on blur, so blur first when saving from the keyboard
  window.document.activeElement?.blur()
  await nextTick()
  if (editMode.value) update()
  else create()
}

function openQuickEntryModal() {
  showQuickEntryModal.value = true
  quickEntryProps.value = { doctype: props.doctype }
  nextTick(closeNow)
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
  // what the defaults and the script's onRender set is not an edit
  openedWith = { ...document.doc }
})
</script>
