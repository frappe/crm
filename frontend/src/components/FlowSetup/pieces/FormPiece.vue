<template>
  <FormEmbedStage
    v-if="published && !editing"
    v-model:site="previewSite"
    :public-url="published.public_url"
    :embed-code="published.embed_code"
    :initial-domains="publisher.domains"
    :disabled="isWorking"
    @continue="place"
    @edit="editFields"
  />
  <div v-else class="pt-3">
    <div class="flex min-h-10 items-center gap-3">
      <TextInput
        v-model="title"
        variant="ghost"
        class="fill-part -ms-2 w-56 shrink-0 rounded-4 font-semibold"
        :disabled="isWorking"
        :aria-label="__('Form title')"
      />
      <span class="min-w-0 truncate text-base text-ink-gray-5">
        {{ summary }}
      </span>
    </div>
    <div
      v-if="!rows && isConfigFailed"
      class="flex min-h-10 items-center gap-3 text-base"
    >
      <span class="text-ink-red-4">{{ __("Couldn't load the form") }}</span>
      <Button variant="ghost" :label="__('Try again')" @click="loadConfig" />
    </div>
    <div
      v-else-if="!rows"
      class="flex min-h-10 items-center gap-3 text-base text-ink-gray-5"
    >
      <LoadingIndicator class="size-4" />{{ __('Loading fields') }}
    </div>
    <TransitionGroup
      v-else
      tag="div"
      move-class="transition-transform duration-200 ease-in-out motion-reduce:transition-none"
    >
      <FormFieldRow
        v-for="(row, index) in rows"
        :key="row.key"
        class="fill-part rounded-4"
        :row="row"
        :is-first="index === 0"
        :is-last="index === rows.length - 1"
        :disabled="isWorking"
        :focus-on-mount="row.key === addedKey"
        @change="Object.assign(row, $event)"
        @move="(by) => (rows = moveRow(rows, index, index + by))"
        @remove="rows.splice(index, 1)"
        @dragstart="dragFrom = index"
        @dragend="dragFrom = -1"
        @drop="drop(index)"
      />
    </TransitionGroup>
    <Button
      v-if="rows"
      class="-ms-2 mt-1"
      variant="ghost"
      icon-left="lucide-plus"
      :label="__('New field')"
      :disabled="isWorking"
      @click="addField"
    />
    <PieceActions class="mt-5">
      <Button
        variant="solid"
        :label="isLive ? __('Update form') : __('Publish form')"
        :loading="publishing"
        :disabled="!canPublish || setup.state.busy"
        @click="publish"
      />
      <Button
        v-if="isEdited"
        variant="ghost"
        :label="__('Undo edits')"
        :disabled="isWorking"
        @click="reset"
      />
      <Button
        v-if="editing"
        variant="ghost"
        :label="__('Keep it as it was')"
        :disabled="isWorking"
        @click="backToEmbed"
      />
      <Button
        v-else-if="isChange"
        variant="ghost"
        :label="__('Keep it as it was')"
        :disabled="isWorking"
        @click="setup.cancelChange()"
      />
      <Button
        v-else
        variant="ghost"
        :label="__('Skip the form')"
        :disabled="isWorking"
        @click="setup.skipPiece('form', __('Web form skipped for now'))"
      />
      <span v-if="newCount" class="ms-auto text-base text-ink-gray-5">
        {{ createsHint }}
      </span>
    </PieceActions>
  </div>
</template>

<script setup>
import PieceActions from './PieceActions.vue'
import FormEmbedStage from './form/FormEmbedStage.vue'
import FormFieldRow from './form/FormFieldRow.vue'
import { FormPublisher } from './form/formPublisher'
import {
  forgetPublished,
  getFormLinks,
  getFormToOpen,
  isPublishedThisRun,
  rememberPublished,
} from './form/savedForm'
import {
  applyPrefill,
  createDraft,
  draftFromConfig,
  getFieldsCount,
  getFreeRoute,
  getNewFields,
  getShownRows,
  isBlocked,
  moveRow,
  newField,
  toPreviewForm,
} from './form/formDraft'
import {
  Button,
  LoadingIndicator,
  TextInput,
  createResource,
  toast,
} from 'frappe-ui'
import { computed, inject, onBeforeUnmount, ref, watch, watchEffect } from 'vue'

const DOCTYPE = 'CRM Lead'

const setup = inject('flowSetup')
const { state, setupPreview } = setup
const isChange = Boolean(state.open?.change)
// Change, a reload before Continue, or a site with a form already opens the
// newest CRM lead form. Undefined until the fresh status is in: a cached one can predate a Publish.
const savedForm = ref(undefined)

const catalog = getResource('crm.api.settings.ui.get_form_fields')
const hiddenSeed = getResource('crm.api.settings.ui.get_hidden_seed')
const config = createResource({
  url: 'crm.api.settings.get_form_config',
  method: 'GET',
})

const title = ref('')
const rows = ref(null)
const base = ref('')
const publishing = ref(false)
const published = ref(null)
// the form is live: publishing updates it
const isLive = ref(false)
// back in the fields from the embed stage (Edit fields)
const editing = ref(false)
const previewSite = ref('')
const addedKey = ref('')
let publisher = null
let pendingPrefill = null
let dragFrom = -1

const isWorking = computed(() => publishing.value || state.busy)
const shownCount = computed(() => getShownRows(rows.value ?? []).length)
const newCount = computed(() => getNewFields(rows.value ?? []).length)
const isEdited = computed(
  () => Boolean(rows.value) && snapshot() !== base.value,
)
// a Change edits the saved form, so it never falls back to a new one
const isConfigFailed = computed(() => isChange && Boolean(config.error))
const canPublish = computed(
  () =>
    rows.value &&
    !isBlocked(rows.value) &&
    title.value.trim() &&
    (publisher.name || hiddenSeed.data),
)
const summary = computed(() =>
  shownCount.value === 1
    ? __('Lead form · 1 field on the form')
    : __('Lead form · {0} fields on the form', [shownCount.value]),
)
const createsHint = computed(() =>
  newCount.value === 1
    ? __('Creates 1 new field, then publishes')
    : __('Creates {0} new fields, then publishes', [newCount.value]),
)

function getResource(url) {
  return createResource({
    url,
    method: 'GET',
    params: { document_type: DOCTYPE },
    cache: [url, DOCTYPE],
    auto: true,
  })
}

watch(
  () => setup.status.fetched || Boolean(setup.status.error),
  (isFresh) => {
    if (!isFresh || savedForm.value !== undefined) return
    savedForm.value = getFormToOpen(setup.status.data?.forms)
    if (savedForm.value) loadConfig()
  },
  { immediate: true },
)

function loadConfig() {
  config.fetch({ name: savedForm.value.name }).catch(() => {})
}

/* The draft starts once the fields (and the saved form, if any) are in. */
watch(
  () => catalog.data && isSavedFormIn(),
  (isReady) => {
    if (isReady && !rows.value) build()
  },
  { immediate: true },
)

/* A first run with a failed config still starts a new draft. */
function isSavedFormIn() {
  if (savedForm.value === undefined) return false
  if (!savedForm.value || config.data) return true
  return Boolean(config.error) && !isChange
}

function build() {
  const saved = config.data?.document_type === DOCTYPE ? config.data : null
  publisher = saved
    ? new FormPublisher({
        name: saved.name,
        form: saved,
        savedFields: saved.fields,
      })
    : new FormPublisher({ form: getNewForm() })
  rows.value = saved
    ? draftFromConfig(saved, catalog.data)
    : createDraft(catalog.data)
  title.value = saved?.title || __('Contact us')
  base.value = snapshot()
  isLive.value = Boolean(saved?.published)
  // this run published it before a reload, Continue not pressed yet: back to the embed stage.
  // A form the site had before opens in the editor.
  if (saved?.published && !isChange && isPublishedThisRun(saved.name)) {
    published.value = getFormLinks(saved.route, saved.title)
  }
  applyPending()
}

/* Edit fields: the published form's fields again; Update form or Keep it as it was comes back here. */
function editFields() {
  editing.value = true
  applyPending()
}

function backToEmbed() {
  reset()
  editing.value = false
}

function addField() {
  const row = newField()
  rows.value.push(row)
  addedKey.value = row.key
}

// only the website the Website step read: the email's domain is a guess, not a site the form may go on
function getNewForm() {
  return {
    document_type: DOCTYPE,
    published: 0,
    allowed_embedding_domains: setupPreview.brand?.website || '',
  }
}

/* Flow's fill from typed text: the title, and fields by label. */
watch(
  () => state.open?.prefill,
  (prefill) => {
    if (!prefill) return
    pendingPrefill = prefill
    applyPending()
  },
  { immediate: true },
)

function applyPending() {
  if (!pendingPrefill || !rows.value || (published.value && !editing.value))
    return
  if (pendingPrefill.title) title.value = pendingPrefill.title
  rows.value = applyPrefill(rows.value, catalog.data, pendingPrefill.fields)
  pendingPrefill = null
}

watchEffect(() => {
  if (!rows.value) return
  Object.assign(
    setupPreview.form,
    toPreviewForm(title.value, rows.value, previewSite.value),
  )
})

function snapshot() {
  return JSON.stringify([title.value, rows.value])
}

function reset() {
  const [savedTitle, savedRows] = JSON.parse(base.value)
  title.value = savedTitle
  rows.value = savedRows
}

function drop(index) {
  if (dragFrom >= 0) rows.value = moveRow(rows.value, dragFrom, index)
  dragFrom = -1
}

async function publish() {
  publishing.value = true
  try {
    const result = await publisher.publish(rows.value, getChanges())
    const isUpdate = isLive.value
    const line = getResultLine(result, isUpdate)
    isLive.value = true
    base.value = snapshot()
    const applying = __('Publishing your form')
    // a Change to a live form is done; a new form goes on to its embed code
    if (isChange && isUpdate && !published.value)
      return setup.finishPiece('form', { line, applying })
    if (!isChange) rememberPublished(publisher.name)
    await setup.sayDone(line, { applying })
    published.value = result
    editing.value = false
  } catch (error) {
    showError(error)
  } finally {
    publishing.value = false
  }
}

/* A new form gets a free route and the hidden required fields (Status) on its first save. */
function getChanges() {
  const changes = { title: title.value.trim() }
  if (publisher.name) return changes
  const taken = (setup.status.data?.forms ?? []).map((form) => form.route)
  return {
    ...changes,
    route: getFreeRoute(changes.title, taken),
    hidden_fields: hiddenSeed.data,
  }
}

function getResultLine({ route, created }, isUpdate) {
  const fields = getFieldsCount(shownCount.value)
  const made =
    created === 1
      ? __('1 new field created')
      : __('{0} new fields created', [created])
  if (isUpdate) {
    return created
      ? __('Form updated · {0} · {1}', [fields, made])
      : __('Form updated · {0}', [fields])
  }
  return created
    ? __('Form published · /crm-form/{0} · {1} · {2}', [route, fields, made])
    : __('Form published · /crm-form/{0} · {1}', [route, fields])
}

/* Continue: new "Allowed on" domains are saved first. */
async function place({ kind, domains }) {
  publishing.value = true
  try {
    await publisher.saveDomains(domains)
  } catch (error) {
    return showError(error)
  } finally {
    publishing.value = false
  }
  const allowed = publisher.domains.split('\n').filter(Boolean)
  let line = __('Sharing the link')
  if (kind === 'code') {
    line = allowed.length
      ? __('Embeds allowed on {0}', [allowed.join(', ')])
      : __('Embed code ready · no sites allowed yet')
  }
  if (await setup.finishPiece('form', { line })) forgetPublished()
}

function showError(error) {
  toast.error(
    error?.messages?.[0] || error?.message || __('Could not save the form'),
  )
}

// left with edits not published (Keep it as it was, or another step's line): the preview shows the saved form again
onBeforeUnmount(() => {
  if (!isEdited.value) return
  reset()
  Object.assign(
    setupPreview.form,
    toPreviewForm(title.value, rows.value, previewSite.value),
  )
})
</script>
