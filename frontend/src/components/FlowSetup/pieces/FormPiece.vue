<template>
  <FormEmbedStage
    v-if="published"
    v-model:site="previewSite"
    :public-url="published.public_url"
    :embed-code="published.embed_code"
    :initial-domains="publisher.domains"
    :disabled="isWorking"
    :is-edited="isEdited"
    :publishing="publishing"
    :can-update="Boolean(canPublish)"
    @continue="place"
    @edit="openEditor"
    @update="publish"
  />
  <PieceLoading v-else-if="!stage" :height="140" />
  <FormAskStage
    v-else-if="stage === 'ask' || stage === 'own'"
    :start="stage"
    @fresh="stage = 'fields'"
    @copy="stage = 'copy'"
  />
  <FormCopyStage
    v-else-if="stage === 'copy'"
    :ready="Boolean(draft)"
    @copied="useCopy"
    @fresh="stage = 'fields'"
    @back="stage = 'own'"
  />
  <!-- the title's 8px box sits 8px in from the outline's top and side: concentric with its 16px corner -->
  <div v-else class="pt-0.5">
    <div class="flex min-h-10 items-center gap-3">
      <TextInput
        :model-value="draft?.title ?? ''"
        variant="ghost"
        class="fill-part -ms-2 w-56 shrink-0 rounded-4 font-semibold"
        :disabled="isWorking || !draft"
        :aria-label="__('Form title')"
        @update:model-value="draft.title = $event"
      />
      <span class="min-w-0 truncate text-base text-ink-gray-5">
        {{ summary }}
      </span>
    </div>
    <PieceStatus
      v-if="!draft && isConfigFailed"
      state="failed"
      :text="__('Couldn\'t load the form')"
      :on-retry="loadConfig"
    />
    <PieceStatus
      v-else-if="!draft"
      state="loading"
      :text="__('Loading fields')"
    />
    <FormOutline
      v-else
      :draft="draft"
      :disabled="isWorking"
      :added-key="addedKey"
    />
    <PieceAddRow
      v-if="draft"
      :label="__('New field')"
      :disabled="isWorking"
      @add="addField"
    />
    <PieceActions
      class="mt-5"
      :primary="{
        label: isLive ? __('Update form') : __('Publish form'),
        loading: publishing,
        disabled: !canPublish || state.busy,
        onClick: publish,
      }"
      :skip="__('Skip the form')"
      :on-skip="skip"
      :disabled="isWorking"
    >
      <Button
        variant="ghost"
        :label="__('Open editor')"
        :disabled="isWorking || !draft"
        @click="openEditor"
      />
      <template v-if="newCount" #hint>{{ createsHint }}</template>
    </PieceActions>
  </div>
  <FormEditorDialog
    v-model:open="isEditorOpen"
    :draft="draft"
    :catalog="catalog.data ?? []"
    :max-columns="2"
    :field-noun="__('Lead field')"
    :locked-hint="__('Every lead needs this field')"
    @update:draft="draft = $event"
  />
</template>

<script setup>
import PieceActions from './PieceActions.vue'
import PieceAddRow from './PieceAddRow.vue'
import PieceLoading from './PieceLoading.vue'
import PieceStatus from './PieceStatus.vue'
import { useStep } from '../useStep'
import FormAskStage from './form/FormAskStage.vue'
import FormCopyStage from './form/FormCopyStage.vue'
import { getCopiedLine } from './form/formCopy'
import FormEmbedStage from './form/FormEmbedStage.vue'
import FormOutline from './form/FormOutline.vue'
import FormEditorDialog from '../../FormEditor/FormEditorDialog.vue'
import { FormPublisher } from './form/formPublisher'
import {
  forgetLinkLater,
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
  draftFromCopy,
  getFieldsCount,
  getFreeRoute,
  getNewFields,
  getShownRows,
  isBlocked,
  newField,
  toPreviewForm,
} from './form/formDraft'
import { addToForm } from '../../FormEditor/formModel'
import { Button, TextInput, createResource, toast } from 'frappe-ui'
import { computed, ref, watch, watchEffect } from 'vue'

const DOCTYPE = 'CRM Lead'

// the draft starts once the fields are in (build); closed with edits not published
// (Keep it as it was, or another step's line), the preview shows the saved form again
const step = useStep({ fill: takeFill, restore: showSavedForm })
const { setup, state, preview: setupPreview, isChange, draft, isEdited } = step
// Change, a reload before Continue, or a site with a form already opens the
// newest CRM lead form. Undefined until the fresh status is in: a cached one can predate a Publish.
const savedForm = ref(undefined)

const catalog = getResource('crm.api.settings.ui.get_form_fields')
const hiddenSeed = getResource('crm.api.settings.ui.get_hidden_seed')
const config = createResource({
  url: 'crm.api.settings.get_form_config',
  method: 'GET',
})

const publishing = ref(false)
const published = ref(null)
// the form is live: publishing updates it
const isLive = ref(false)
const isEditorOpen = ref(false)
const previewSite = ref('')
const addedKey = ref('')
// '' until the saved form is known; ask: does the site have a form? own: what to do with it;
// copy: the page to copy it from; fields: the form's fields
const stage = ref('')
let publisher = null
// a review row starts from the drafted form, as from Flow's fill
let pendingPrefill = step.review?.draft ?? null

const isWorking = computed(() => publishing.value || state.busy)
const shownCount = computed(() =>
  draft.value ? getShownRows(draft.value).length : 0,
)
const newCount = computed(() =>
  draft.value ? getNewFields(draft.value).length : 0,
)
// a Change edits the saved form, so it never falls back to a new one
const isConfigFailed = computed(() => isChange && Boolean(config.error))
const canPublish = computed(
  () =>
    draft.value &&
    !isBlocked(draft.value) &&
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
    // a saved form, or a fill from Flow, goes straight to the fields
    stage.value = savedForm.value || pendingPrefill ? 'fields' : 'ask'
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
    if (isReady && !draft.value) build()
  },
  { immediate: true },
)

/* A first run with a failed config still starts a new draft, with the hidden values once they are in. */
function isSavedFormIn() {
  if (savedForm.value === undefined) return false
  if (savedForm.value && config.data) return true
  if (savedForm.value && (!config.error || isChange)) return false
  return Boolean(hiddenSeed.data || hiddenSeed.error)
}

function build() {
  const saved = config.data?.document_type === DOCTYPE ? config.data : null
  publisher = saved
    ? new FormPublisher({ name: saved.name, form: saved })
    : new FormPublisher({ form: getNewForm() })
  step.rebase(
    saved
      ? draftFromConfig(saved, catalog.data)
      : createDraft(catalog.data, hiddenSeed.data ?? []),
  )
  isLive.value = Boolean(saved?.published)
  // this run published it before a reload, Continue not pressed yet: back to the embed stage.
  // A form the site had before opens in the editor.
  if (saved?.published && !isChange && isPublishedThisRun(saved.name)) {
    published.value = getFormLinks(saved.route, saved.title)
  }
  applyPending()
  // the drafted form is where Undo goes back to
  if (step.isReview) step.rebase()
}

/* The editor dialog, from the fields stage or the embed stage; Flow's fill waiting for the draft goes in first. */
function openEditor() {
  applyPending(true)
  isEditorOpen.value = true
}

/* A page's form copied: it takes the fresh draft's place, and the editor opens on it. Nothing is published. */
function useCopy(copy) {
  step.rebase(draftFromCopy(copy, catalog.data, hiddenSeed.data ?? []))
  setup.say('flow', getCopiedLine(copy, draft.value))
  stage.value = 'fields'
  isEditorOpen.value = true
}

function addField() {
  const row = newField()
  addToForm(draft.value, row)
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
function takeFill(prefill) {
  pendingPrefill = prefill
  if (stage.value) stage.value = 'fields'
  applyPending()
}

/* On the embed stage the fill waits for the editor. */
function applyPending(isEditing = false) {
  if (!pendingPrefill || !draft.value || (published.value && !isEditing)) return
  const next = applyPrefill(draft.value, catalog.data, pendingPrefill.fields)
  if (pendingPrefill.title) next.title = pendingPrefill.title
  draft.value = next
  pendingPrefill = null
}

watchEffect(() => {
  if (!draft.value) return
  Object.assign(
    setupPreview.form,
    toPreviewForm(draft.value, previewSite.value),
  )
})

async function publish() {
  if (step.isReview) return step.review.save(getReviewForm())
  publishing.value = true
  try {
    const result = await publisher.publish(draft.value, getRoute())
    const isUpdate = isLive.value
    const line = getResultLine(result, isUpdate)
    isLive.value = true
    step.rebase()
    const applying = __('Publishing your form')
    // a Change to a live form is done; a new form goes on to its embed code
    if (isChange && isUpdate && !published.value)
      return step.finish({ line, applying })
    if (!isChange) rememberPublished(publisher.name)
    forgetLinkLater()
    await setup.sayDone(line, { applying })
    published.value = result
  } catch (error) {
    showError(error)
  } finally {
    publishing.value = false
  }
}

/* A new form gets a free route on its first save. */
// untouched, the drafted fields stay as Flow wrote them (the new form's own fields left out)
function getReviewForm() {
  if (!isEdited.value) return step.review.draft
  const fields = getShownRows(draft.value).map((row) => row.label)
  return { title: draft.value.title ?? '', fields }
}

function getRoute() {
  if (publisher.name) return {}
  const taken = (setup.status.data?.forms ?? []).map((form) => form.route)
  return { route: getFreeRoute(draft.value.title.trim(), taken) }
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
  if (await step.finish({ line })) forgetPublished()
}

function skip() {
  forgetLinkLater()
  step.skip()
}

function showError(error) {
  toast.error(
    error?.messages?.[0] || error?.message || __('Could not save the form'),
  )
}

function showSavedForm() {
  if (!isEdited.value) return
  step.undo()
  Object.assign(
    setupPreview.form,
    toPreviewForm(draft.value, previewSite.value),
  )
}
</script>
