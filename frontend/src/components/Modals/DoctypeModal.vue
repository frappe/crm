<!-- A record's Quick Entry form in a dialog (a bottom sheet on a phone), to Edit; a new
     record is created in its create form (utils/createRecord).
     `routed`: the record's own address holds it open (utils/recordDialog). Its record
     script's header buttons sit in the footer, its menus, quick actions and Delete in ⋯
     (utils/recordDialogActions). A script `body` draws in place of the form until Edit,
     and may set the header (utils/recordBody). An app's page in views.json `body`
     (pageFiles/pages.js) draws there in place of both, with `doctype` and `name`,
     unless `standard`; a right-click on it offers Open standard page (`openStandard`). -->
<template>
  <FormSheet
    v-if="isPhone"
    v-model:open="open"
    :title="heading"
    :subtitle="subtitle"
    :closeOnBack="!routed"
    :submitLabel="__('Update')"
    :loading="document.save.loading"
    :disabled="isPending"
    :cancel="editing ? cancelEdit : null"
    @submit="submit"
  >
    <template v-if="actions.menu.length" #title-end>
      <DropdownSheet
        v-if="actions.menu.length"
        :options="actions.menu"
        :title="__('Actions')"
      >
        <Button icon="lucide-ellipsis" :aria-label="__('More actions')" />
      </DropdownSheet>
    </template>
    <StandardPageMenu v-if="showBody" :open="openStandardBody">
      <component :is="body.component" v-bind="bodyProps" />
    </StandardPageMenu>
    <component
      :is="skeleton.component"
      v-else-if="content === 'skeleton'"
      :record="skeletonRecord"
    />
    <template v-else>
      <!-- the list row's values until the record loads; they take no edits -->
      <FieldLayout
        v-if="hasForm"
        :tabs="layout.data"
        :data="doc"
        :placeholder="rowValues"
        :doctype="doctype"
        :docname="docname"
        :inert="isPending"
        :class="{ 'record-pending': isPending }"
      />
      <RecordBodySkeleton v-else />
      <ErrorMessage v-if="error" :message="__(error)" />
    </template>
    <!-- a body's one main action is the footer's full-width button -->
    <template v-if="content !== 'form'" #actions>
      <Button
        v-if="bodyButtons.phoneMain"
        size="lg"
        variant="solid"
        :label="bodyButtons.phoneMain.label"
        :iconLeft="bodyButtons.phoneMain.icon"
        @click="bodyButtons.phoneMain.onClick"
      />
      <!-- the main button's place, while the body or its data is on its way -->
      <Skeleton
        v-else-if="isBodyLoading && keepsPhoneMain"
        class="h-10 rounded-5"
      />
      <span v-else class="hidden" />
    </template>
  </FormSheet>
  <Dialog
    v-else
    v-model:open="open"
    :size="doctype === 'FCRM Note' ? '2xl' : 'xl'"
    bare
  >
    <template #default>
      <!-- a right-click on the dialog, not on a field: its ⋯ items -->
      <ActionContextMenu :groups="menuGroups">
        <div class="flex w-full flex-col">
          <div
            ref="dialogBody"
            class="bg-surface-elevation-2 px-4 pb-6 pt-5 sm:px-6"
            @keydown.meta.enter.capture.prevent.stop="submit"
            @keydown.ctrl.enter.capture.prevent.stop="submit"
          >
            <div class="mb-5 flex items-start justify-between gap-2">
              <div class="flex min-w-0 flex-col gap-1.5">
                <Dialog.Title as-child>
                  <h3
                    v-if="heading"
                    class="text-3xl-semibold leading-7 text-ink-gray-9"
                  >
                    {{ heading }}
                  </h3>
                  <!-- a body names its heading, and the line under it, once it draws -->
                  <Skeleton v-else class="my-1 h-5 w-40 rounded" />
                </Dialog.Title>
                <Skeleton
                  v-if="!heading"
                  class="my-[3.5px] h-3.5 w-52 rounded"
                />
                <p v-if="subtitle" class="text-p-base text-ink-gray-5">
                  {{ subtitle }}
                </p>
              </div>
              <div class="flex flex-1 items-center justify-end gap-1">
                <Button
                  v-for="button in bodyButtons.header"
                  :key="button.name || button.label"
                  :variant="button.solid ? 'solid' : 'subtle'"
                  :label="button.label"
                  :iconLeft="button.icon"
                  @click="button.onClick"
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
            <StandardPageMenu v-if="showBody" :open="openStandardBody">
              <component :is="body.component" v-bind="bodyProps" />
            </StandardPageMenu>
            <component
              :is="skeleton.component"
              v-else-if="content === 'skeleton'"
              :record="skeletonRecord"
            />
            <div v-else>
              <FieldLayout
                v-if="hasForm"
                :tabs="layout.data"
                :data="doc"
                :placeholder="rowValues"
                :doctype="doctype"
                :docname="docname"
                :inert="isPending"
                :class="{ 'record-pending': isPending }"
              />
              <RecordBodySkeleton v-else />
              <ErrorMessage v-if="error" class="mt-4" :message="__(error)" />
            </div>
          </div>
          <div
            v-if="content === 'form' || actions.footer.length"
            class="flex items-center gap-2 px-4 pb-7 pt-4 sm:px-6"
          >
            <template v-for="item in actions.footer" :key="item.label">
              <component
                :is="item.component"
                v-if="item.component"
                v-bind="item.props"
              />
              <ShortcutTooltip
                v-else
                :label="item.label"
                :combo="item.shortcut && getShortcutCombo(item.shortcut)"
                :disabled="!item.shortcut"
              >
                <Button
                  variant="ghost"
                  :label="item.label"
                  :iconRight="item.icon"
                  :disabled="Boolean(item.disabled) || isPending"
                  @click="item.onClick(closeNow)"
                />
              </ShortcutTooltip>
            </template>
            <Button
              v-if="editing"
              class="ml-auto"
              :label="__('Cancel')"
              @click="cancelEdit"
            />
            <Button
              v-if="content === 'form'"
              :class="{ 'ml-auto': !editing }"
              variant="solid"
              :label="__('Update')"
              :loading="document.save.loading"
              :disabled="isPending"
              @click="submit"
            />
          </div>
        </div>
      </ActionContextMenu>
    </template>
  </Dialog>
</template>

<script setup>
import ActionContextMenu from '@/components/ContextMenu/ActionContextMenu.vue'
import { fromMenuOptions } from '@/components/ContextMenu/recordMenu'
import FieldLayout from '@/components/FieldLayout/FieldLayout.vue'
import RecordBodySkeleton from '@/components/GenericRecord/RecordBodySkeleton.vue'
import StandardPageMenu from '@/components/StandardPageMenu.vue'
import DropdownSheet from '@/components/DropdownSheet.vue'
import FormSheet from '@/components/FormSheet.vue'
import { useDocument } from '@/data/document'
import { globalStore } from '@/stores/global'
import { useRecordActions } from '@/composables/recordActions'
import { useTabTitle } from '@/composables/tabTitle'
import { isPhone } from '@/composables/phone'
import { setupCustomizations } from '@/utils'
import { confirmDiscard } from '@/utils/dialogs'
import { getRecordBodySkeleton } from '@/pageFiles/recordSkeletons'
import { getReplacement } from '@/pageFiles/pages'
import {
  announceRecordDialogWrite,
  getOpenedRecord,
} from '@/utils/recordDialog'
import { getRecordFileBody } from '@/data/script'
import { useRecordBodyData } from '@/data/recordBodyData'
import { getQuickEntryLayout } from '@/data/quickEntryLayout'
import { isFormKitReady } from '@/fieldKit/phone'
import { getMeta } from '@/stores/meta'
import { getHeaderItems } from '@/data/scriptSettings'
import {
  getBodyButtons,
  getDialogContent,
  getRecordBodyProps,
  placeHeaderItems,
} from '@/utils/recordBody'
import { useShortcut } from '@/composables/useKeyboardShortcuts'
import { getShortcutCombo, matchesShortcut } from '@/utils/shortcuts'
import ShortcutTooltip from '@/components/ShortcutTooltip.vue'
import { Dialog, Dropdown, Skeleton, call, toast } from 'frappe-ui'
import {
  ref,
  computed,
  useTemplateRef,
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
  /** The record's address holds the dialog open; its host closes it by leaving that address. */
  routed: { type: Boolean, default: false },
  /** The page was loaded at the record's address: the page under it draws its own skeleton. */
  pageLoad: { type: Boolean, default: false },
  /** The address asks for the standard body (`?standard=1`): no app's page in place of it. */
  standard: { type: Boolean, default: false },
  /** Opens the standard body, from a right-click on an app's page in place of it. */
  openStandard: { type: Function, default: null },
})

const show = defineModel({ type: Boolean })

const emit = defineEmits(['afterUpdate'])

const router = useRouter()

const { $dialog, $socket } = globalStore()

const {
  document,
  permissions,
  scripts,
  triggerOnRender,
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

const layout = getQuickEntryLayout(props.doctype)
const { doctypeMeta } = getMeta(props.doctype)

const error = ref(null)
// a record's dialog is Edit while its record loads
// (a new record is created in its create form: utils/createRecord)
const editMode = computed(() => Boolean(props.docname || document.doc?.name))
const heading = computed(() => {
  if (showBody.value && pageBody.value) return pageTitle.value
  if (showBody.value && bodyHeader.value.title) return bodyHeader.value.title
  if (content.value !== 'form') return ''
  return __('Edit {0}', [title.value])
})
// the record's title field, as the list row showed it until the record loads
const recordTitle = computed(() => {
  const field = doctypeMeta.value?.title_field
  const values = rowValues.value || doc.value
  return (field && values[field]) || heading.value
})
const subtitle = computed(() =>
  showBody.value ? bodyHeader.value.subtitle || '' : '',
)

// a record script's body draws in place of the form until Edit; it may give the
// header one primary action through setHeader. Until the scripts set it, a
// doctype whose record.js has a body shows its skeleton, never the form.
const pageBody = computed(() =>
  editMode.value && !props.standard
    ? getReplacement(props.doctype, 'body')
    : null,
)
// a right-click on an app's page body opens the standard one
const openStandardBody = computed(() =>
  pageBody.value ? props.openStandard : null,
)
const body = computed(
  () =>
    (pageBody.value && { component: pageBody.value.component }) ||
    (editMode.value && document.body) ||
    null,
)
// a page body's heading: the record's title, else its name
const pageTitle = computed(() => {
  const field = doctypeMeta.value?.title_field
  return (field && doc.value[field]) || props.docname
})
const fileBody = computed(() => getRecordFileBody(props.doctype))
const editing = ref(false)
const content = computed(() =>
  getDialogContent({
    isSaved: editMode.value,
    editing: editing.value,
    fileBody: fileBody.value,
    body: body.value,
    scriptsLoaded: Boolean(document.scriptsLoaded),
  }),
)
const showBody = computed(() => content.value === 'body')
const skeleton = getRecordBodySkeleton(props.doctype)
const bodyHeader = shallowRef({})
// where the body's buttons draw: in the header on a computer, the footer and ⋯
// on a phone; with them the header items its record.js places (body.header)
const bodyButtons = computed(() =>
  showBody.value
    ? getBodyButtons(
        placeHeaderItems(
          bodyHeader.value,
          getHeaderItems(document),
          body.value.header,
          { hasData: !isBodyLoading.value },
        ),
        isPhone.value,
      )
    : { header: [], phoneMain: null, menu: [] },
)
// the body's data loads with the dialog, from the cache when it opened before
const bodyData = useRecordBodyData(
  props.doctype,
  props.docname,
  () => body.value || fileBody.value,
)
// a body may set its main button only once its data is in
const isBodyLoading = computed(
  () =>
    content.value === 'skeleton' ||
    (showBody.value &&
      Boolean(body.value.data) &&
      !bodyData.failed.value &&
      (!bodyData.data.value || bodyData.isPartial.value)),
)
// the skeleton has the body's shape from the record, else the list row it was
// opened from; a phone sheet's footer keeps the place of the body's main button
const isRecordLoaded = computed(() => Boolean(document.doc?.name))
const skeletonRecord = computed(() =>
  isRecordLoaded.value ? document.doc : bodyData.row,
)
const keepsPhoneMain = computed(() =>
  skeleton.hasPhoneMain(skeletonRecord.value, {
    canWrite: Boolean(permissions.data?.permissions?.write ?? true),
  }),
)
// The dialog shows once its first frame can have its final shape: the record
// (else the list row it was opened from), a form's Quick Entry layout and meta, and,
// for a doctype with no skeleton of its own, its record.js, which says whether
// a body or the form draws. On a page load the page under it draws its own
// skeleton meanwhile; opened from another page, it shows after HOLD_MS at
// most, so a click is never left without a skeleton.
const HOLD_MS = 300
const isReady = computed(() => {
  if (content.value === 'body' && pageBody.value) return true
  if (editMode.value && !isRecordLoaded.value && !bodyData.row) return false
  if (content.value === 'form')
    return Boolean(layout.data && doctypeMeta.value && isFormKitReady.value)
  return skeleton.isOwn || fileBody.value !== undefined
})
// a form opened from a list row draws the row's values until the record loads;
// they take no edits, so the fields and Update wait for the record
const rowValues = computed(() =>
  editMode.value && !isRecordLoaded.value && bodyData.row
    ? { ...bodyData.row }
    : null,
)
const isPending = computed(() => editMode.value && !isRecordLoaded.value)
// the record's form, once its layout and the record (or its row) are in; until
// then a skeleton, if the dialog had to show first
const hasForm = computed(
  () =>
    Boolean(layout.data && isFormKitReady.value) &&
    (!isPending.value || Boolean(rowValues.value)),
)
const isHeld = ref(!isReady.value)
if (isHeld.value && !props.pageLoad) {
  setTimeout(() => (isHeld.value = false), HOLD_MS)
}
watch(isReady, (ready) => ready && (isHeld.value = false))
const bodyProps = computed(() =>
  pageBody.value
    ? { doctype: props.doctype, name: props.docname }
    : getRecordBodyProps(body.value, {
        doctype: props.doctype,
        name: props.docname,
        doc: doc.value,
        data: bodyData,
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

const actions = useRecordActions({
  doctype: props.doctype,
  name: () => props.docname,
  title,
  document,
  permissions,
  isSaved: editMode,
  hasFullPage: props.routed,
  closesByBack: true,
  first: () =>
    showBody.value
      ? [
          {
            label: __('Edit {0}', [title.value]),
            icon: 'lucide-pencil',
            onClick: startEdit,
          },
          ...bodyButtons.value.menu,
        ]
      : [],
  close: closeNow,
  onLeave: () => (isLeaving = true),
  hideUnder: (isHidden) => (isUnderCustomize.value = isHidden),
})

const menuGroups = computed(() => fromMenuOptions(actions.value.menu))

// the record's keys, as on its page, from its footer and ⋯ (⌘⌫ Delete, a
// script action's own key): the dialog is their page while nothing opens over it
const dialogBody = useTemplateRef('dialogBody')
const findMenuAction = (event) =>
  [
    ...actions.value.footer.map((item) => ({
      ...item,
      onClick: () => item.onClick(closeNow),
    })),
    ...actions.value.menu.flatMap((group) => group.options),
  ].find(
    (option) =>
      option.shortcut &&
      !option.disabled &&
      matchesShortcut(event, option.shortcut),
  )
useShortcut({
  match: findMenuAction,
  scope: 'record',
  within: () => dialogBody.value,
  enabled: () => open.value && !isPending.value,
  action: (event) => findMenuAction(event).onClick(),
})

// closing with unsaved edits asks first; a routed dialog asks as its address is
// left. The record stays cached, so discarded edits are reloaded away.
let isLeaving = false
const isDirty = () => !isLeaving && Boolean(document.isDirty)

// Edit fields hides it under the Customize dialog, still at its address
const isUnderCustomize = ref(false)

const open = computed({
  get: () => show.value && !isHeld.value && !isUnderCustomize.value,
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
  document.reload()
  return true
}

if (props.routed) {
  const removeGuard = router.beforeEach((to) =>
    isThisRecord(getOpenedRecord(to)) ? true : mayLeave(),
  )
  onBeforeUnmount(removeGuard)
  // a record that is gone or not permitted has its toast; its dialog goes
  watch(loadError, (failed) => failed && closeNow())
  // the browser tab names the record while its address holds it open
  useTabTitle(recordTitle)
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
  if (content.value !== 'form' || isPending.value) return
  // editors save their text on blur, so blur first when saving from the keyboard
  window.document.activeElement?.blur()
  await nextTick()
  update()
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

onMounted(() => triggerOnRender())
</script>

<style scoped>
/* fields that wait for their record dim only when the wait shows, so a quick
   load does not blink */
.record-pending {
  animation: record-pending 150ms ease-out 300ms forwards;
}
@keyframes record-pending {
  to {
    opacity: 0.6;
  }
}
</style>
