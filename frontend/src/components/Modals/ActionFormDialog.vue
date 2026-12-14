<!-- A page script action's form (pageScripts/actions.js): a CRM Fields Layout of
     form.doctype, drawn as a record's create dialog is, with a "Choose existing"
     switch for each of form.existing. A bottom sheet on a phone. Submit stays
     open until the action ran; a stop or an error shows here, values kept. -->
<template>
  <DefineBody>
    <!-- a wide form keeps its switches on one line, each label beside its switch -->
    <div
      v-if="switches.length"
      class="mb-5 flex flex-col gap-3"
      :class="{ 'sm:flex-row sm:gap-x-10': isWide }"
    >
      <Switch
        v-for="item in switches"
        :key="item.fieldname"
        v-model="picked[item.fieldname]"
        :class="{ 'sm:w-fit': isWide }"
        :label="item.label"
      />
    </div>
    <!-- autofocus: the dialog leaves first focus to us, not to its header buttons -->
    <div v-if="tabs" :ref="(el) => (body = el)" autofocus>
      <FieldLayout :tabs="tabs" :data="document.doc" :doctype="form.doctype" />
    </div>
    <RecordBodySkeleton v-else autofocus />
    <ErrorMessage v-if="error" class="mt-4" :message="error" />
  </DefineBody>
  <FormSheet
    v-if="isPhone"
    v-model:open="open"
    :title="heading"
    :submitLabel="submitLabel"
    :loading="submitting"
    :disabled="!tabs"
    @submit="submitForm"
  >
    <ReuseBody />
  </FormSheet>
  <Dialog v-else v-model:open="open" :size="size" bare>
    <template #default>
      <!-- the dialog has only a max height: the root lays the body out as a flex item -->
      <div
        class="flex max-h-[calc(100dvh-6rem)] flex-col"
        @keydown.enter.capture="onEnter"
      >
        <div
          class="flex items-center justify-between gap-2 bg-surface-elevation-2 px-4 pb-5 pt-5 sm:px-6"
        >
          <Dialog.Title as-child>
            <h3 class="text-3xl-semibold leading-7 text-ink-gray-9">
              {{ heading }}
            </h3>
          </Dialog.Title>
          <div class="flex items-center gap-1">
            <Button
              v-if="canEditLayout"
              variant="ghost"
              class="w-7"
              icon="lucide-pencil"
              :tooltip="__('Edit fields layout')"
              :aria-label="__('Edit fields layout')"
              @click="editLayout"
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
        <ScrollArea
          class="flex min-h-0 flex-1 flex-col bg-surface-elevation-2"
          viewportClass="min-h-0 flex-1 px-4 pb-6 sm:px-6"
        >
          <ReuseBody />
        </ScrollArea>
        <div class="flex items-center justify-end gap-2 px-4 pb-7 pt-4 sm:px-6">
          <Button
            variant="solid"
            :label="submitLabel"
            :loading="submitting"
            :disabled="!tabs"
            @click="submitForm"
          />
        </div>
      </div>
    </template>
  </Dialog>
</template>

<script setup>
import FieldLayout from '@/components/FieldLayout/FieldLayout.vue'
import FormSheet from '@/components/FormSheet.vue'
import RecordBodySkeleton from '@/components/GenericRecord/RecordBodySkeleton.vue'
import { openCustomizeDialog } from '@/components/CustomizeDialog/customizeDialog'
import { isPhone } from '@/composables/phone'
import { isMobileView } from '@/composables/settings'
import { useDocument } from '@/data/document'
import { getFieldsLayout } from '@/data/quickEntryLayout'
import { isFormKitReady } from '@/fieldKit/phone'
import { getExistingValues, normalizeExisting } from '@/pageScripts/actions'
import { getFieldCommands } from '@/pageScripts/host'
import { getMeta } from '@/stores/meta'
import { usersStore } from '@/stores/users'
import { confirmDiscard } from '@/utils/dialogs'
import { getDoctypeNoun } from '@/utils/doctypeRoutes'
import { getExistingTabs, getSectionFields } from '@/utils/existingSections'
import { withStatusSelects } from '@/utils/statusFields'
import {
  fieldsToFill,
  getSelectDefaults,
  layoutFieldsOf,
} from '@/utils/fieldTransforms'
import { createReusableTemplate } from '@vueuse/core'
import { Dialog, ErrorMessage, ScrollArea, Switch } from 'frappe-ui'
import { computed, nextTick, reactive, ref, watch } from 'vue'

const props = defineProps({
  /** `{ doctype, layout, title, submitLabel, existing }` */
  form: { type: Object, required: true },
  values: { type: Object, default: () => ({}) },
  /** The action's label, the heading when the form has no title. */
  title: { type: String, default: '' },
  /** The action's `dialogSize`, a frappe-ui Dialog size; a phone's sheet has none. */
  size: { type: String, default: 'xl' },
  /** `(values, fields)`: runs the action; a throw keeps the dialog open. */
  submit: { type: Function, required: true },
})

const emit = defineEmits(['resolve'])

// the form, in a phone's sheet or a computer's dialog
const [DefineBody, ReuseBody] = createReusableTemplate()

const layoutType = props.form.layout || 'Quick Entry'
const layout = getFieldsLayout(props.form.doctype, layoutType)
const { doctypeMeta } = getMeta(props.form.doctype)
const {
  document,
  triggerOnRender,
  triggerOnBeforeCreate,
  markMissingRequired,
} = useDocument(props.form.doctype)
const fields = getFieldCommands(document)
const { isManager } = usersStore()

const noun = computed(() => getDoctypeNoun(props.form.doctype))
const heading = computed(() =>
  props.form.title
    ? __(props.form.title)
    : props.title || __('Create {0}', [noun.value]),
)
const submitLabel = computed(() => __(props.form.submitLabel || 'Create'))
const canEditLayout = computed(
  () =>
    isManager() &&
    !isMobileView.value &&
    ['Quick Entry', 'Required Fields'].includes(layoutType),
)

// each existing Link field, and whether its switch is on: a starting value turns it on
const existing = normalizeExisting(props.form.existing)
const picked = reactive(
  Object.fromEntries(
    Object.keys(existing).map((name) => [name, Boolean(props.values[name])]),
  ),
)
const switches = computed(() =>
  Object.keys(existing).map((fieldname) => ({
    fieldname,
    label: __('Choose existing {0}', [getLinkLabel(fieldname).toLowerCase()]),
  })),
)

function getLinkLabel(fieldname) {
  const field = doctypeMeta.value?.fields?.find(
    (f) => f.fieldname === fieldname,
  )
  return __(field?.label || fieldname)
}

const isReady = computed(() =>
  Boolean(layout.data && doctypeMeta.value && isFormKitReady.value),
)
const tabs = computed(() => {
  if (!isReady.value) return null
  const layoutTabs = getExistingTabs(
    withNewName(layout.data),
    existing,
    picked,
    doctypeMeta.value,
  )
  return withStatusSelects(layoutTabs, document.doc)
})

// a wide dialog puts the switches on one line, set before the layout loads
const WIDE_SIZES = ['3xl', '4xl', '5xl', '6xl', '7xl']
const isWide = computed(() => WIDE_SIZES.includes(props.size))

// a doctype named by the user (autoname: prompt) asks for the name first
function withNewName(layoutTabs) {
  if (doctypeMeta.value?.autoname?.toLowerCase() !== 'prompt') return layoutTabs
  const hasName = layoutFieldsOf(layoutTabs).some(
    (field) => field.fieldname === '__newname',
  )
  if (hasName || !layoutTabs[0]?.sections?.[0]) return layoutTabs
  const [first, ...rest] = layoutTabs
  const [section, ...sections] = first.sections
  const field = {
    fieldname: '__newname',
    label: __('Name'),
    fieldtype: 'Data',
    reqd: 1,
  }
  const [column, ...columns] = section.columns
  return [
    {
      ...first,
      sections: [
        {
          ...section,
          columns: [
            { ...column, fields: [field, ...column.fields] },
            ...columns,
          ],
        },
        ...sections,
      ],
    },
    ...rest,
  ]
}

// The dialog shows once its first frame has its final shape, the layout from
// the cache on a reopen; a first open waits HOLD_MS at most, then draws a skeleton.
const HOLD_MS = 300
const show = ref(true)
const isHeld = ref(!isReady.value)
if (isHeld.value) setTimeout(() => (isHeld.value = false), HOLD_MS)
watch(isReady, (ready) => ready && (isHeld.value = false))

const open = computed({
  get: () => show.value && !isHeld.value,
  set: (value) => (value ? (show.value = true) : requestClose()),
})

// the first field takes focus once drawn; a phone's keyboard would cover the sheet
const body = ref(null)
const FIRST_FIELD =
  'input:not([disabled]):not([type=checkbox]), textarea:not([disabled]), [contenteditable=true]'
watch([body, open], async ([element, isOpen]) => {
  if (!element || !isOpen || isPhone.value) return
  await nextTick()
  element.querySelector(FIRST_FIELD)?.focus()
})

const error = ref('')
const submitting = ref(false)
let openedWith = {}
let isDone = false

document.doc = {
  __newDocument: true,
  doctype: props.form.doctype,
  ...props.values,
}
document.missingRequired = null
triggerOnRender().finally(() => (openedWith = { ...document.doc }))

// a new record shows the Select values the server saves, so none looks unset;
// they are not edits, so closing asks nothing for them
watch(
  () => layout.data,
  (layoutTabs) => {
    if (!layoutTabs) return
    const defaults = getSelectDefaults(layoutTabs, document.doc)
    openedWith = { ...defaults, ...openedWith }
    document.doc = { ...defaults, ...document.doc }
  },
  { immediate: true },
)

async function requestClose() {
  if (!isDone && hasNewValues() && !(await confirmDiscard(noun.value))) return
  close(null)
}

function close(outcome) {
  isDone = true
  show.value = false
  document.missingRequired = null
  fields.clearErrors()
  emit('resolve', outcome)
}

// a new record has edits once a field holds a value it did not open with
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

// Enter in a one-line field submits, as Cmd/Ctrl+Enter anywhere does; a list
// that is open (a Link, a Select) takes its own Enter
function onEnter(event) {
  const target = event.target
  const isCommand = event.metaKey || event.ctrlKey
  const isLine =
    target?.tagName === 'INPUT' &&
    target.getAttribute('aria-expanded') !== 'true'
  if (!isCommand && !isLine) return
  event.preventDefault()
  event.stopPropagation()
  submitForm()
}

async function submitForm() {
  if (submitting.value || !tabs.value) return
  // editors save their text on blur, so blur first when saving from the keyboard
  window.document.activeElement?.blur()
  await nextTick()
  error.value = ''
  fields.clearErrors()
  await triggerOnBeforeCreate?.()
  if (hasMissingRequired()) return
  submitting.value = true
  try {
    const result = await props.submit(getValues(), fields)
    close({ result })
  } catch (failure) {
    // a field's own error shows under it
    error.value = failure?.fieldname ? '' : getErrorMessage(failure)
  } finally {
    submitting.value = false
  }
}

// each empty required field shows its own error, and the form lands on the first
function hasMissingRequired() {
  return markMissingRequired(fieldsToFill(tabs.value, document.doc)).length > 0
}

// the record's values, without what only the dialog keeps
function getValues() {
  const { __newDocument, doctype, ...values } = document.doc
  return getExistingValues(
    values,
    existing,
    picked,
    getSectionFields(layout.data || []),
  )
}

function getErrorMessage(failure) {
  if (failure?.exc_type === 'MandatoryError') {
    const names = (failure.messages || []).map((message) =>
      message.split(': ').at(-1).trim(),
    )
    return __('Mandatory field error: {0}', [names.join(', ')])
  }
  return (
    failure?.messages?.[0] ||
    failure?.message ||
    __('Could not create {0}', [noun.value])
  )
}

// the Customize dialog on this form's part: Quick entry or Required fields
function editLayout() {
  openCustomizeDialog({
    doctype: props.form.doctype,
    doc: document.doc,
    initialPart: layoutType,
  })
  nextTick(() => close(null))
}
</script>
