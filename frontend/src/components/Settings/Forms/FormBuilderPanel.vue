<template>
  <div class="flex h-full flex-col text-ink-gray-8">
    <!-- header -->
    <div
      v-if="!embedded"
      class="flex items-center justify-between px-6 pt-8 pb-4"
    >
      <div class="flex items-center gap-2">
        <Button
          variant="ghost"
          icon-left="lucide-chevron-left"
          :label="model?.title || __('Untitled')"
          size="md"
          class="-ml-4 cursor-pointer !max-w-96 !justify-start !pr-0 text-lg-semibold text-ink-gray-7 no-underline hover:bg-transparent hover:no-underline hover:opacity-70 focus:bg-transparent focus:outline-none focus:ring-0"
          @click="goBack"
        />
        <Badge
          v-if="dirty"
          variant="subtle"
          theme="amber"
          size="sm"
          :label="__('Not Saved')"
        />
      </div>
      <div class="flex items-center gap-4">
        <div
          class="flex items-center justify-between gap-2 h-7"
          @click="togglePublish"
        >
          <Switch size="sm" :model-value="Boolean(form.published)" />
          <span class="text-sm text-ink-gray-7">{{ __('Publish') }}</span>
        </div>
        <Button
          :disabled="!dirty"
          :label="__('Save')"
          theme="gray"
          variant="solid"
          :loading="saving"
          @click="saveNow"
        />
      </div>
    </div>

    <div
      v-if="loaded"
      :class="
        embedded
          ? ''
          : fillsPane
            ? 'flex min-h-0 flex-1 flex-col px-6'
            : 'flex-1 overflow-y-auto px-6 pb-6'
      "
    >
      <div
        class="wf-tabs"
        :class="{ 'wf-embedded': embedded, 'wf-fill': fillsPane }"
      >
        <Tabs v-model="activeTab" as="div" :tabs="visibleTabs">
          <template #tab-panel="{ tab }">
            <!-- EDITOR TAB -->
            <!-- the form editor at the pane's full width: the form in its card, the panel on the right -->
            <div
              v-if="tab.value === 'editor'"
              :class="embedded ? '' : '-mx-6 flex min-h-0 flex-1 flex-col'"
            >
              <FormEditorStage
                v-if="model"
                class="min-h-0 flex-1"
                v-model:selection="selection"
                :model
                :catalog="availableFields.data ?? []"
                :to-row="toRow"
                :max-columns="MAX_COLUMNS"
                :field-noun="__('{0} field', [docLabel(form.document_type)])"
                :locked-hint="
                  __(
                    'Every booking needs this, so the form always asks for it.',
                  )
                "
                :mandatory-hint="
                  __(
                    'The record needs this field. Remove it to give it a hidden value.',
                  )
                "
                @removed="onFieldRemoved"
                @added="onFieldAdded"
              >
                <template #field-extra="{ row, size }">
                  <FieldRules
                    :row
                    :size
                    :always-asked="lockedFields.includes(row.fieldname)"
                    :guest-select-missing="
                      row.fieldtype === 'Link' &&
                      guestSelect[row.options] === false
                    "
                    :granting="Boolean(grantingSelect[row.options])"
                    @grant-guest="grantGuestSelect(row.options)"
                  />
                </template>
              </FormEditorStage>
            </div>

            <!-- SETTINGS TAB -->
            <div
              v-else-if="tab.value === 'settings'"
              class="flex flex-col pt-5"
            >
              <!-- form details -->
              <div>
                <div class="flex flex-col gap-1">
                  <span class="text-lg-semibold text-ink-gray-8">{{
                    __('Form details')
                  }}</span>
                  <span class="text-p-sm text-ink-gray-6">{{
                    __('Basic settings for this form.')
                  }}</span>
                </div>
                <div class="mt-3.5 flex flex-col gap-4">
                  <div class="grid grid-cols-2 gap-4">
                    <div>
                      <div class="mb-1.5 text-sm text-ink-gray-5">
                        {{ __('Route') }}
                      </div>
                      <div
                        class="flex h-7 cursor-text items-center rounded-4 border border-transparent bg-surface-gray-2 px-2.5 text-base transition-colors hover:bg-surface-gray-3 focus-within:border-outline-gray-4 focus-within:bg-surface-base"
                        @click="focusRouteEnd"
                      >
                        <span class="shrink-0 text-ink-gray-4">/crm-form/</span>
                        <input
                          v-model="form.route"
                          class="min-w-0 flex-1 border-0 bg-transparent p-0 text-base text-ink-gray-8 placeholder:text-ink-gray-4 focus:outline-none focus:ring-0"
                          @input="(routeEdited = true), markDirty()"
                        />
                      </div>
                    </div>
                    <FormControl
                      v-model="doctypeModel"
                      type="select"
                      :label="__('Maps to')"
                      :options="targetOptions"
                    />
                  </div>
                  <FormControl
                    v-model="form.success_message"
                    type="textarea"
                    :label="__('Success message')"
                    :rows="4"
                    :placeholder="__('Shown after a successful submission')"
                    @input="markDirty"
                  />
                  <div>
                    <FormControl
                      v-model="form.redirect_url"
                      type="text"
                      :label="__('Redirect URL')"
                      :placeholder="__('https://example.com/thank-you')"
                      @input="markDirty"
                    />
                    <p class="mt-1.5 text-p-sm text-ink-gray-5">
                      {{
                        __(
                          'Send visitors here after they submit. Leave blank to show the success message.',
                        )
                      }}
                    </p>
                  </div>
                </div>
              </div>
            </div>

            <!-- SHARE TAB -->
            <div v-else class="flex flex-col pt-5">
              <p v-if="!form.published" class="mb-5 text-p-sm text-ink-gray-5">
                {{
                  __(
                    'This form isn’t published yet. Turn on Publish to make the link and embeds live.',
                  )
                }}
              </p>

              <!-- link -->
              <div>
                <div class="flex flex-col gap-1">
                  <span class="text-lg-semibold text-ink-gray-8">{{
                    __('Link')
                  }}</span>
                  <span class="text-p-sm text-ink-gray-6">{{
                    __('Send people straight to the hosted form.')
                  }}</span>
                </div>
                <div class="mt-3.5 flex items-center gap-2">
                  <TextInput
                    class="flex-1"
                    size="sm"
                    readonly
                    :modelValue="publicUrl"
                  >
                    <template #suffix>
                      <button
                        class="flex text-ink-gray-5 transition-colors hover:text-ink-gray-8"
                        :title="__('Copy link')"
                        @click="
                          copyToClipboard(publicUrl),
                            capture('form_embed_copied', { embed_type: 'link' })
                        "
                      >
                        <LucideCopy class="h-4 w-4" />
                      </button>
                    </template>
                  </TextInput>
                  <a :href="publicUrl" target="_blank">
                    <Button :label="__('Open')">
                      <template #prefix
                        ><LucideExternalLink class="h-4 w-4"
                      /></template>
                    </Button>
                  </a>
                </div>
              </div>

              <hr class="my-8 border-outline-gray-2" />

              <!-- embed -->
              <div>
                <div class="flex flex-col gap-1">
                  <span class="text-lg-semibold text-ink-gray-8">{{
                    __('Embed')
                  }}</span>
                  <span class="text-p-sm text-ink-gray-6">{{
                    __('Drop the form into your own website.')
                  }}</span>
                </div>

                <div class="mt-3.5 flex flex-col gap-5">
                  <!-- iframe (isolated) -->
                  <div>
                    <div class="mb-1 text-base text-ink-gray-5">
                      {{ __('iframe') }}
                    </div>
                    <p class="mb-2 text-p-sm text-ink-gray-5">
                      {{
                        __(
                          'Sandboxed in a frame. Simplest, but a fixed height and its own styling.',
                        )
                      }}
                    </p>
                    <div class="relative">
                      <textarea
                        readonly
                        rows="3"
                        class="w-full resize-none rounded-5 border border-outline-gray-2 bg-surface-gray-1 py-2 pl-3 pr-10 font-mono text-xs text-ink-gray-7 focus:border-outline-gray-4 focus:outline-none focus:ring-0 focus-visible:outline-none"
                        :value="iframeSnippet"
                      />
                      <button
                        class="absolute right-2 top-2 flex text-ink-gray-5 transition-colors hover:text-ink-gray-8"
                        :title="__('Copy')"
                        @click="
                          copyToClipboard(iframeSnippet),
                            capture('form_embed_copied', {
                              embed_type: 'iframe',
                            })
                        "
                      >
                        <LucideCopy class="h-4 w-4" />
                      </button>
                    </div>
                  </div>
                </div>
              </div>

              <hr class="my-8 border-outline-gray-2" />

              <!-- allowed domains -->
              <div>
                <div class="flex flex-col gap-1">
                  <span class="text-lg-semibold text-ink-gray-8">{{
                    __('Allowed domains')
                  }}</span>
                  <span class="text-p-sm text-ink-gray-6">
                    {{
                      __(
                        'Sites where this form may be embedded, one per line. Browsers block the iframe on any site not listed here.',
                      )
                    }}
                  </span>
                </div>
                <textarea
                  v-model="form.allowed_embedding_domains"
                  rows="3"
                  spellcheck="false"
                  placeholder="https://www.example.com"
                  class="mt-3.5 w-full resize-none rounded-5 border border-outline-gray-2 px-3 py-2 font-mono text-xs text-ink-gray-8 focus:border-outline-gray-4 focus:outline-none focus:ring-0 focus-visible:outline-none"
                  @input="markDirty"
                />
                <p
                  v-if="invalidEmbeddingDomains.length"
                  class="mt-1.5 text-xs text-ink-red-5"
                >
                  {{
                    __('Not a valid domain and will be ignored: {0}', [
                      invalidEmbeddingDomains.join(', '),
                    ])
                  }}
                </p>
                <p
                  v-else-if="!embeddingDomains.length"
                  class="mt-1.5 text-xs text-ink-gray-5"
                >
                  {{
                    __(
                      'No domains added. The embed will only work on this site until you add one.',
                    )
                  }}
                </p>
              </div>
            </div>
          </template>
        </Tabs>
      </div>
    </div>
  </div>
</template>

<script setup>
import {
  Badge,
  Button,
  Switch,
  Tabs,
  TextInput,
  FormControl,
  call,
  frappeRequest,
  toast,
  createResource,
} from 'frappe-ui'
import FieldRules from '@/components/Settings/Forms/FieldRules.vue'
import FormEditorStage from '@/components/FormEditor/FormEditorStage.vue'
import {
  BREAK_TYPES,
  fieldsFromSections,
  sectionsFromFields,
} from '@/components/FormEditor/formLayout'
import { getRow, isAlwaysRequired } from '@/components/FormEditor/formModel'
import LucideCopy from '~icons/lucide/copy'
import LucideShare2 from '~icons/lucide/share-2'
import LucideExternalLink from '~icons/lucide/external-link'
import LucideLayoutList from '~icons/lucide/layout-list'
import LucideSettings from '~icons/lucide/settings'
import { globalStore } from '@/stores/global'
import { useTelemetry } from '@framework/ui/telemetry'
import { copyToClipboard } from '@/utils'
import { ref, reactive, computed, watch } from 'vue'

const { $dialog } = globalStore()
const { capture } = useTelemetry()

const props = defineProps({
  name: { type: String, required: true },
  // just the field editor, for a page that holds its own form (booking pages):
  // no header, title, settings or share; the host page calls save()
  embedded: { type: Boolean, default: false },
  // fields that can't be removed or made optional beyond the doctype's own
  lockedFields: { type: Array, default: () => [] },
})
const emit = defineEmits(['back', 'saved'])

const targetOptions = [
  { label: 'Lead', value: 'CRM Lead' },
  { label: 'Deal', value: 'CRM Deal' },
]
const docLabel = (dt) => targetOptions.find((o) => o.value === dt)?.label || dt

const loaded = ref(false)
const saving = ref(false)
const dirty = ref(false)

const savedPublished = ref(false)
const activeTab = ref('editor')
const tabs = [
  { value: 'editor', label: __('Editor'), iconLeft: LucideLayoutList },
  { value: 'settings', label: __('Settings'), iconLeft: LucideSettings },
  { value: 'share', label: __('Share'), iconLeft: LucideShare2 },
]
const visibleTabs = computed(() => (props.embedded ? tabs.slice(0, 1) : tabs))
// the editor fills the pane below the tabs, its stage and panel scroll on their own
const fillsPane = computed(
  () => !props.embedded && activeTab.value === 'editor',
)
// while a draft still has an auto-generated route, keep it in sync with the
// title; once the user edits the route (or the form is published) we stop
const routeEdited = ref(false)

function slugify(v) {
  return (v || '')
    .toString()
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
}

// clicking the /crm-form/ prefix or the box padding focuses the slug input with
// the caret at the end (not the start)
function focusRouteEnd(e) {
  if (e.target.tagName === 'INPUT') return
  const input = e.currentTarget.querySelector('input')
  if (!input) return
  input.focus()
  input.setSelectionRange(input.value.length, input.value.length)
}

// The form editor's model (FormEditor/formModel.js) owns the title,
// description, button label, layout and hidden values while the form is open;
// syncFromModel() writes them back to `form` for save().
const model = ref(null)
const selection = ref({ kind: 'form', key: '' })
// the model as last written to `form`, so only real edits mark the form dirty
let synced = ''

// doctype-mandatory fields removed from the visible form. Each carries a default
// value that's applied on submission so the record can still be created.
const hiddenFields = computed(() => model.value?.hidden ?? [])

// fieldnames the target doctype marks mandatory (from the field catalog). These
// stay required in the form and, when removed, drop into hiddenFields.
const mandatorySet = computed(
  () =>
    new Set(
      (availableFields.data || [])
        .filter((f) => f.reqd)
        .map((f) => f.fieldname),
    ),
)
function isMandatory(fieldname) {
  return (
    mandatorySet.value.has(fieldname) || props.lockedFields.includes(fieldname)
  )
}
function catalogDefault(fieldname) {
  const c = (availableFields.data || []).find((f) => f.fieldname === fieldname)
  return c?.default || ''
}

// per target doctype: can a guest select it? Drives the Link-field warning in
// field settings. Fail-open on error so a failed check doesn't nag.
const guestSelect = reactive({})
const grantingSelect = reactive({})
async function ensureGuestSelect(doctype) {
  if (!doctype || doctype in guestSelect) return
  guestSelect[doctype] = true
  try {
    const res = await frappeRequest({
      url: 'crm.api.settings.ui.link_field_guest_access',
      method: 'GET',
      params: { doctype },
    })
    guestSelect[doctype] = !!res?.guest_can_select
  } catch {
    guestSelect[doctype] = true
  }
}
// published forms accept Link fields only for records guests may select
function isBlockedLink(field) {
  if (field.fieldtype !== 'Link') return false
  const inCatalog = (availableFields.data || []).find(
    (f) => f.fieldname === field.fieldname,
  )
  return !(guestSelect[field.options] ?? inCatalog?.guest_can_select ?? true)
}
// author's explicit, informed choice to expose a doctype's records to guests
async function grantGuestSelect(doctype) {
  if (!doctype || grantingSelect[doctype]) return
  grantingSelect[doctype] = true
  try {
    const res = await call('crm.api.settings.ui.grant_guest_link_access', {
      doctype,
    })
    guestSelect[doctype] = !!res?.guest_can_select
    if (guestSelect[doctype]) {
      toast.success(__('Guests can now select {0} records.', [doctype]))
    }
  } catch (e) {
    toast.error(e?.messages?.[0] || __('Could not grant guest access.'))
  } finally {
    grantingSelect[doctype] = false
  }
}

const form = reactive({
  name: props.name,
  title: '',
  route: '',
  document_type: 'CRM Lead',
  description: '',
  submit_button_label: 'Submit',
  success_message: '',
  redirect_url: '',
  allowed_embedding_domains: '',
  published: 0,
  fields: [],
})

const publicUrl = computed(
  () => `${window.location.origin}/crm-form/${form.route}`,
)
const embeddingDomains = computed(() =>
  (form.allowed_embedding_domains || '').split(/\s+/).filter(Boolean),
)
// mirror the server's ALLOWED_EMBEDDING_DOMAIN_RE (crm/www/crm_form.py): bare host,
// optional scheme/port, optional leading "*." wildcard. Anything else is dropped
// from the CSP header server-side, so flag it here instead of failing silently.
const EMBEDDING_DOMAIN_RE =
  /^(https?:\/\/)?(\*\.)?[a-zA-Z0-9](?:[a-zA-Z0-9.-]*[a-zA-Z0-9])?(?::\d+)?$/
const invalidEmbeddingDomains = computed(() =>
  embeddingDomains.value.filter((d) => !EMBEDDING_DOMAIN_RE.test(d)),
)

const iframeSnippet = computed(
  () =>
    `<iframe src="${publicUrl.value}?embed=1" width="100%" height="640" style="border:0" title="${form.title || 'Web form'}"></iframe>`,
)

// every edit funnels through markDirty(), which just flags unsaved changes;
// the user persists explicitly via the header Save button (saveNow)
function markDirty() {
  dirty.value = true
}
// header Save button: persist and confirm (errors are toasted inside save())
async function saveNow() {
  if (!dirty.value || saving.value) return
  const ok = await save()
  if (ok) toast.success(__('Form updated'))
}
// with autosave gone, warn before leaving the editor with unsaved changes
// (same $dialog pattern as the Assignment Rule page)
function goBack() {
  if (dirty.value) {
    $dialog({
      title: __('Unsaved Changes'),
      message: __(
        'Are you sure you want to go back? Unsaved changes will be lost.',
      ),
      variant: 'solid',
      actions: [
        {
          label: __('Go Back'),
          variant: 'solid',
          onClick: ({ close }) => {
            emit('back')
            close()
          },
        },
      ],
    })
    return
  }
  emit('back')
}

// a section can hold this many columns before it gets too cramped to build/fill
const MAX_COLUMNS = 4

/* An editor row for a web form row, or for a doctype field added from Add field. */
function toRow(field) {
  return {
    key: field.fieldname,
    fieldname: field.fieldname,
    label: field.label || field.fieldname,
    fieldtype: field.fieldtype,
    options: field.options ?? '',
    reqd: Boolean(field.reqd),
    locked: props.lockedFields.includes(field.fieldname),
    mandatory: isMandatory(field.fieldname),
    isNew: false,
    description: field.field_description || '',
    saved: {
      placeholder: '',
      depends_on: '',
      mandatory_depends_on: '',
      read_only_depends_on: '',
      ...field,
    },
  }
}

function rebuildModel(hidden = model.value?.hidden ?? []) {
  model.value = {
    title: form.title,
    description: form.description,
    submitLabel: form.submit_button_label,
    rows: form.fields
      .filter((field) => !BREAK_TYPES.includes(field.fieldtype))
      .map(toRow),
    sections: sectionsFromFields(form.fields),
    hidden,
  }
  synced = JSON.stringify(model.value)
}

function syncFromModel() {
  const current = model.value
  form.title = current.title
  form.description = current.description
  form.submit_button_label = current.submitLabel
  form.fields = fieldsFromSections(current.sections, (key) => {
    const row = getRow(current, key)
    return {
      ...row.saved,
      fieldname: row.fieldname,
      label: row.label,
      fieldtype: row.fieldtype,
      options: row.options,
      reqd: Boolean(row.reqd) || isAlwaysRequired(row),
      field_description: row.description,
    }
  })
}

/* Every edit in the editor reaches `form`; a draft's route follows its title. */
watch(
  model,
  (current) => {
    const now = JSON.stringify(current)
    if (!current || now === synced) return
    synced = now
    const titleChanged = current.title !== form.title
    syncFromModel()
    if (titleChanged && !routeEdited.value && !form.published) {
      form.route = slugify(form.title)
    }
    markDirty()
  },
  { deep: true },
)

/* A field the record needs gets a hidden value when it leaves the form. */
function onFieldRemoved(row) {
  if (
    !row.mandatory ||
    hiddenFields.value.some((h) => h.fieldname === row.fieldname)
  )
    return
  model.value.hidden.push({
    fieldname: row.fieldname,
    label: row.label,
    fieldtype: row.fieldtype,
    options: row.options || '',
    default: catalogDefault(row.fieldname),
  })
  toast.info(
    __('{0} moved to hidden values. Set a value for it.', [
      row.label || row.fieldname,
    ]),
  )
}

/* A field back on the form leaves the hidden values. */
function onFieldAdded(row) {
  model.value.hidden = model.value.hidden.filter(
    (h) => h.fieldname !== row.fieldname,
  )
  if (row.fieldtype === 'Link') ensureGuestSelect(row.options)
  capture('form_field_added', { field_type: row.fieldtype })
}

// load
createResource({
  url: 'crm.api.settings.get_form_config',
  method: 'GET',
  params: { name: props.name },
  auto: true,
  onSuccess: (doc) => {
    form.title = doc.title || ''
    form.route = doc.route || ''
    form.document_type = doc.document_type || 'CRM Lead'
    form.description = doc.description || ''
    form.submit_button_label = doc.submit_button_label || 'Submit'
    form.success_message = doc.success_message || ''
    form.redirect_url = doc.redirect_url || ''
    form.allowed_embedding_domains = doc.allowed_embedding_domains || ''
    form.published = doc.published || 0
    savedPublished.value = !!form.published
    form.fields = (doc.fields || []).map((f) => ({
      name: f.name,
      fieldname: f.fieldname,
      label: f.label,
      fieldtype: f.fieldtype,
      options: f.options,
      reqd: !!f.reqd,
      placeholder: f.placeholder,
      field_description: f.field_description,
      depends_on: f.depends_on || '',
      mandatory_depends_on: f.mandatory_depends_on || '',
      read_only_depends_on: f.read_only_depends_on || '',
    }))
    // resolve guest-access state up front so a Link field can warn in its settings
    form.fields.forEach((f) => {
      if (f.fieldtype === 'Link') ensureGuestSelect(f.options)
    })
    rebuildModel((doc.hidden_fields || []).map(toHidden))
    // only keep auto-syncing the route if it's still an untouched default
    routeEdited.value = !/^untitled-form(-\d+)?$/.test(form.route)
    loaded.value = true
    availableFields.reload()
  },
})

const availableFields = createResource({
  url: 'crm.api.settings.ui.get_form_fields',
  method: 'GET',
  makeParams: () => ({ document_type: form.document_type }),
})

/* The catalog marks which fields the record needs; it loads after the form. */
watch(
  () => availableFields.data,
  () => {
    if (!model.value) return
    const clean = JSON.stringify(model.value) === synced
    for (const row of model.value.rows)
      row.mandatory = isMandatory(row.fieldname)
    if (clean) synced = JSON.stringify(model.value)
  },
)

// select is bound to this so we can intercept the change and confirm before
// dropping incompatible fields; cancelling leaves form.document_type untouched
// so the dropdown snaps back to the current value
const doctypeModel = computed({
  get: () => form.document_type,
  set: (v) => requestDoctypeChange(v),
})

async function requestDoctypeChange(newDt) {
  if (!newDt || newDt === form.document_type) return
  const fields = await frappeRequest({
    url: 'crm.api.settings.ui.get_form_fields',
    method: 'GET',
    params: { document_type: newDt },
  })
  const valid = new Set((fields || []).map((f) => f.fieldname))
  const wouldDrop = form.fields.filter(
    (f) => !BREAK_TYPES.includes(f.fieldtype) && !valid.has(f.fieldname),
  ).length

  if (!wouldDrop) {
    commitDoctype(newDt, valid)
    return
  }
  $dialog({
    title: __('Change form type?'),
    message: __(
      "Switching to {0} will remove {1} field(s) that don't exist on {0}. This can't be undone.",
      [docLabel(newDt), wouldDrop],
    ),
    variant: 'danger',
    actions: [
      {
        label: __('Change & remove fields'),
        variant: 'solid',
        theme: 'red',
        onClick: ({ close }) => {
          commitDoctype(newDt, valid)
          close()
        },
      },
    ],
  })
}

function toHidden(field) {
  return {
    fieldname: field.fieldname,
    label: field.label,
    fieldtype: field.fieldtype,
    options: field.options || '',
    default: field.default ?? '',
  }
}

async function commitDoctype(newDt, valid) {
  syncFromModel()
  form.document_type = newDt
  selection.value = { kind: 'form', key: '' }
  await availableFields.reload()
  const before = form.fields.length
  form.fields = form.fields.filter(
    (f) => BREAK_TYPES.includes(f.fieldtype) || valid.has(f.fieldname),
  )
  const dropped = before - form.fields.length
  // reconcile the fields we kept against the new doctype's real definitions:
  // pick up its options and enforce its mandatory flags
  const catalog = new Map(
    (availableFields.data || []).map((f) => [f.fieldname, f]),
  )
  form.fields.forEach((f) => {
    const c = catalog.get(f.fieldname)
    if (!c) return
    f.options = c.options
    if (c.reqd) f.reqd = true
    if (f.fieldtype === 'Link') ensureGuestSelect(f.options)
  })
  // rebuild hidden fields for the new doctype: its system-hidden fields (Status,
  // with the right options + default), plus any hidden fillable-mandatory field
  // that's still mandatory here (keeping the author's default)
  const newHidden = await frappeRequest({
    url: 'crm.api.settings.ui.get_hidden_seed',
    method: 'GET',
    params: { document_type: newDt },
  })
  const stillMandatory = hiddenFields.value.filter(
    (h) => catalog.has(h.fieldname) && mandatorySet.value.has(h.fieldname),
  )
  rebuildModel([...(newHidden || []).map(toHidden), ...stillMandatory])
  markDirty()
  if (dropped) {
    toast.info(
      __('{0} field(s) removed. Not available on {1}.', [
        dropped,
        docLabel(newDt),
      ]),
    )
  }
}

async function save({ silent = false } = {}) {
  // drafts auto-save freely; only a published form requires every hidden field
  // to carry a default (an empty one would break record creation)
  if (form.published) {
    const missing = hiddenFields.value.filter(
      (h) => !String(h.default || '').trim(),
    )
    if (missing.length) {
      if (!silent)
        toast.error(
          __('Set a default value for hidden required field(s): {0}', [
            missing.map((h) => h.label || h.fieldname).join(', '),
          ]),
        )
      return false
    }
    const links = form.fields.filter(isBlockedLink)
    if (links.length) {
      if (!silent)
        toast.error(
          __('Grant guest access or remove before publishing: {0}', [
            links.map((f) => f.label || f.fieldname).join(', '),
          ]),
        )
      return false
    }
  }
  if (saving.value) return false
  saving.value = true
  syncFromModel()
  try {
    const doc = await call('crm.api.settings.save_form', {
      name: form.name,
      form: {
        title: form.title,
        route: form.route,
        document_type: form.document_type,
        description: form.description,
        submit_button_label: form.submit_button_label,
        success_message: form.success_message,
        redirect_url: form.redirect_url,
        allowed_embedding_domains: form.allowed_embedding_domains,
        published: form.published ? 1 : 0,
        fields: form.fields.map((f) => ({
          fieldname: f.fieldname,
          label: f.label,
          fieldtype: f.fieldtype,
          options: f.options,
          reqd: f.reqd ? 1 : 0,
          placeholder: f.placeholder,
          field_description: f.field_description,
          depends_on: f.depends_on || '',
          mandatory_depends_on: f.mandatory_depends_on || '',
          read_only_depends_on: f.read_only_depends_on || '',
        })),
        hidden_fields: hiddenFields.value.map((h) => ({
          fieldname: h.fieldname,
          label: h.label,
          fieldtype: h.fieldtype,
          options: h.options,
          default: h.default,
        })),
      },
    })
    form.route = doc.route
    if (form.published && !savedPublished.value) {
      capture('form_published', { source: 'builder' })
    }
    savedPublished.value = !!form.published
    dirty.value = false
    emit('saved')
    return true
  } catch (e) {
    if (!silent)
      toast.error(e?.messages?.[0] || e?.message || __('Could not save'))
    return false
  } finally {
    saving.value = false
  }
}

// header Publish toggle: flip the flag locally (instant, no animation) and mark
// dirty — like Assignment Rule's Enabled switch, it persists on Save, where the
// publish guard (every hidden field needs a default) is enforced
function togglePublish() {
  form.published = form.published ? 0 : 1
  markDirty()
}

defineExpose({ save, dirty })
</script>

<style>
/* The frappe-ui Tabs root is overflow-hidden, which would trap a sticky child;
   relax it so the tab list can stick to the outer scroll container. */
.wf-embedded [role='tablist'] {
  display: none;
}

.wf-tabs > div {
  overflow: visible;
}

.wf-fill,
.wf-fill > div,
/* the closed tabs' panels keep their hidden attribute */
.wf-fill [data-slot='tab-panel']:not([hidden]) {
  display: flex;
  flex: 1;
  flex-direction: column;
  min-height: 0;
}

/* Keep just the tab bar (Editor / Settings / Share) pinned to the top while the
   panel scrolls. px-0 aligns the labels + underline with the content below
   (frappe-ui bakes px-5 into the list). */
.wf-tabs [role='tablist'] {
  position: sticky;
  top: 0;
  z-index: 10;
  padding-left: 0;
  padding-right: 0;
  background-color: var(--surface-elevation-2);
}
</style>
