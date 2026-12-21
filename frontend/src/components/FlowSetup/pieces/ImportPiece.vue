<template>
  <div
    class="-mx-3 -mb-3 mt-1.5 rounded-6 px-3 pb-3 transition-colors duration-200 motion-reduce:transition-none"
    :class="{ 'bg-surface-gray-2': dragging }"
    @dragenter.prevent="onDragEnter"
    @dragover.prevent
    @dragleave="onDragLeave"
    @drop.prevent="onDrop"
  >
    <input
      ref="fileInput"
      type="file"
      :accept="SHEET_TYPES.join(',')"
      class="hidden"
      @change="onSelect"
    />
    <template v-if="isPicking">
      <div class="flex min-h-10 items-center gap-3 text-base">
        <LoadingIndicator
          v-if="stage === 'reading'"
          class="size-4 shrink-0 text-ink-gray-5"
        />
        <span
          v-else
          class="lucide-upload size-4 shrink-0 text-ink-gray-5"
          aria-hidden="true"
        />
        <span class="min-w-0 flex-1 truncate text-ink-gray-7">
          {{ pickLine }}
        </span>
        <Progress
          v-if="stage === 'uploading'"
          class="w-40 shrink-0"
          :value="upload.progress.value"
        />
      </div>
      <PieceActions class="mt-5">
        <Button
          ref="chooseButton"
          variant="solid"
          icon-left="lucide-file-spreadsheet"
          :label="__('Choose a file')"
          :loading="stage !== 'drop'"
          :disabled="state.busy"
          @click="chooseFile"
        />
        <Button
          v-if="isOffer"
          variant="ghost"
          :label="__('Not now')"
          :disabled="isWorking"
          @click="notNow"
        />
        <Button
          v-else-if="state.open?.change"
          variant="ghost"
          :label="__('Keep it as it was')"
          :disabled="isWorking"
          @click="setup.cancelChange()"
        />
        <Button
          v-else
          variant="ghost"
          :label="__('No sheet now')"
          :disabled="isWorking"
          @click="skip"
        />
        <ImportExportTips />
        <span v-if="error" class="ms-auto text-base text-ink-red-4">
          {{ error }}
        </span>
      </PieceActions>
    </template>
    <template v-else>
      <ImportColumns
        :columns="columns"
        :fields="fields"
        :whole-file="isWholeFile(sheet.preview.value)"
        :disabled="isWorking"
      />
      <div class="mt-5 flex min-h-8 items-center gap-3 text-base">
        <span class="min-w-0 flex-1 truncate text-ink-gray-7">
          {{ statusLine }}
        </span>
        <Progress
          v-if="stage === 'importing'"
          class="w-40 shrink-0"
          :value="importProgress"
        />
      </div>
      <PieceActions class="mt-3">
        <Button
          v-if="stage === 'imported'"
          variant="solid"
          :label="__('Continue')"
          :loading="state.busy"
          @click="finish(result)"
        />
        <template v-else>
          <Button
            variant="solid"
            :label="importLabel"
            :disabled="Boolean(blockReason) || state.busy"
            :loading="stage === 'importing'"
            @click="importLeads"
          />
          <Button
            variant="ghost"
            :label="__('Use another file')"
            :disabled="isWorking"
            @click="anotherFile"
          />
          <Button
            v-if="state.open?.change"
            variant="ghost"
            :label="__('Keep it as it was')"
            :disabled="isWorking"
            @click="setup.cancelChange()"
          />
        </template>
        <ImportFailures :result="result" />
        <span v-if="hint" class="ms-auto text-base" :class="hint.class">
          {{ hint.text }}
        </span>
      </PieceActions>
    </template>
  </div>
</template>

<script setup>
import PieceActions from './PieceActions.vue'
import LoadingIndicator from '@/components/Icons/LoadingIndicator.vue'
import ImportColumns from './import/ImportColumns.vue'
import ImportExportTips from './import/ImportExportTips.vue'
import ImportFailures from './import/ImportFailures.vue'
import {
  getBlockReason,
  getColumns,
  getPreviewLeads,
  getSummary,
  isWholeFile,
  plural,
} from './import/importColumns'
import { getDoneLine, getResultKind } from './import/importResult'
import { getCreatedLabels, useSheetImport } from './import/useSheetImport'
import { SHEET_TYPES, useSheetUpload } from './import/useSheetUpload'
import { getMeta } from '@/stores/meta'
import { Button, Progress } from 'frappe-ui'
import { computed, inject, onBeforeUnmount, onMounted, ref, watch } from 'vue'

const UNSUPPORTED_TYPES = [
  'Table',
  'Table MultiSelect',
  'Attach',
  'Attach Image',
]
// set by the lead itself: its series, and Full Name from First and Last Name
const UNOFFERED_FIELDS = ['naming_series', 'lead_name']

const setup = inject('flowSetup')
const { state, setupPreview } = setup
// opened by the form step for the past entries of the site's own form
const isOffer = state.open?.offer === 'past_entries'
const { getFields, meta } = getMeta('CRM Lead')
const upload = useSheetUpload()
const sheet = useSheetImport()

// drop, uploading, reading, map, importing, imported (some rows failed)
const stage = ref('drop')
const columns = ref([])
const result = ref(null)
const error = ref('')
const dragging = ref(false)
const fileInput = ref(null)
const chooseButton = ref(null)
let hasImported = false

const fields = computed(() =>
  getFields().filter(
    (field) =>
      !field.read_only &&
      !UNSUPPORTED_TYPES.includes(field.fieldtype) &&
      !UNOFFERED_FIELDS.includes(field.fieldname),
  ),
)
const isPicking = computed(() =>
  ['drop', 'uploading', 'reading'].includes(stage.value),
)
const isWorking = computed(
  () => !['drop', 'map'].includes(stage.value) || state.busy,
)
const rows = computed(() => sheet.preview.value?.total_number_of_rows ?? 0)
const blockReason = computed(() => getBlockReason(columns.value, fields.value))

const pickLine = computed(() => {
  const name = upload.fileName.value
  if (stage.value === 'uploading') return __('Uploading {0}', [name])
  if (stage.value === 'reading') return __('Reading {0}', [name])
  return isOffer
    ? __("Drop your form's export here (.csv, .xlsx)")
    : __('Drop a CSV or Excel file anywhere here')
})
const importLabel = computed(() =>
  plural(rows.value, __('Import 1 lead'), __('Import {0} leads', [rows.value])),
)
const importProgress = computed(() => {
  const progress = sheet.progress.value
  return progress?.total ? (progress.current / progress.total) * 100 : 0
})
const statusLine = computed(() => {
  if (stage.value === 'imported') return getLine(result.value)
  const progress = sheet.progress.value
  if (stage.value !== 'importing') return getSummary(columns.value, rows.value)
  return progress?.total
    ? __('Importing {0} of {1}', [progress.current, progress.total])
    : __('Starting the import')
})
const hint = computed(() => {
  if (error.value) return { text: error.value, class: 'text-ink-red-4' }
  if (stage.value !== 'map' || !blockReason.value) return null
  return { text: blockReason.value, class: 'text-ink-amber-6' }
})

// the first rows show as leads in the live preview while the columns are mapped
watch(
  () =>
    isPicking.value
      ? null
      : getPreviewLeads(columns.value, sheet.preview.value, {
          draft: !result.value || getResultKind(result.value) === 'failed',
        }),
  (leads) => leads && setPreviewLeads(leads),
)

// Flow asked to open the file chooser: browsers open it only on a click, so the button takes focus
onMounted(() => {
  watch(
    () => state.open?.path,
    (path) =>
      path === 'file' &&
      stage.value === 'drop' &&
      chooseButton.value?.$el?.focus(),
    { immediate: true },
  )
})

function chooseFile() {
  fileInput.value?.click()
}

function onSelect(event) {
  const file = event.target.files?.[0]
  event.target.value = ''
  if (file) readFile(file)
}

/* Uploads the file and reads its columns into a Data Import of leads. */
async function readFile(file) {
  error.value = ''
  result.value = null
  try {
    stage.value = 'uploading'
    const fileUrl = await upload.upload(file)
    stage.value = 'reading'
    const preview = await sheet.read(fileUrl)
    if (!fields.value.length) await meta.reload()
    columns.value = getColumns(preview, fields.value)
    stage.value = 'map'
    setup.say('me', file.name)
    setup.say('flow', getReadLine(preview, file.name))
  } catch (failure) {
    stage.value = 'drop'
    error.value = getMessage(failure)
  }
}

async function importLeads() {
  error.value = ''
  result.value = null
  stage.value = 'importing'
  try {
    result.value = await sheet.run(columns.value)
  } catch (failure) {
    stage.value = 'map'
    error.value = getMessage(failure)
    return
  }
  const kind = getResultKind(result.value)
  hasImported = kind !== 'failed'
  if (kind === 'done') return finish(result.value)
  stage.value = kind === 'partial' ? 'imported' : 'map'
  if (kind === 'failed') error.value = __('The import did not go through')
}

/* A failed save keeps the result on screen, with Continue to try again. */
async function finish(outcome) {
  const done = await setup.finishPiece('import', {
    line: getLine(outcome),
    applying: __('Adding your leads'),
  })
  if (!done) stage.value = 'imported'
}

function anotherFile() {
  setup.say('me', __('Use another file'))
  setup.say('flow', __('Sure. Drop the other file.'))
  reset()
}

function skip() {
  reset()
  setup.skipPiece('import', __('No spreadsheet for now'))
}

/* A sheet not picked as a channel stays off; one picked is put off. */
function notNow() {
  if (state.steps.import !== 'off') return skip()
  reset()
  setup.say('me', __('Not now'))
  setup.finishPiece('import', { status: 'off' })
}

function reset() {
  hasImported = false
  stage.value = 'drop'
  columns.value = []
  result.value = null
  error.value = ''
  setPreviewLeads([])
}

function getLine(outcome) {
  return getDoneLine({
    result: outcome,
    fileName: upload.fileName.value,
    created: getCreatedLabels(columns.value),
    notes: outcome.notes,
  })
}

function getReadLine(preview, fileName) {
  const count = preview.total_number_of_rows
  return plural(
    count,
    __(
      '1 row in {0}. Here is how I matched the columns. Change any that are wrong.',
      [fileName],
    ),
    __(
      '{0} rows in {1}. Here is how I matched the columns. Change any that are wrong.',
      [count, fileName],
    ),
  )
}

/* Only the preview's rows from this piece change; other pieces' leads stay. */
function setPreviewLeads(leads) {
  setupPreview.leads = [
    ...setupPreview.leads.filter((lead) => lead.source !== 'import'),
    ...leads,
  ]
}

function onDragEnter() {
  if (stage.value === 'drop' && !state.busy) dragging.value = true
}

function onDragLeave(event) {
  if (!event.currentTarget.contains(event.relatedTarget)) dragging.value = false
}

function onDrop(event) {
  const wasDragging = dragging.value
  dragging.value = false
  const file = event.dataTransfer?.files?.[0]
  if (wasDragging && file) readFile(file)
}

function getMessage(failure) {
  return (
    failure?.messages?.[0] || failure?.message || __('Something went wrong')
  )
}

// left before importing (Keep it as it was, or another step's line): the sheet's draft rows leave the preview
onBeforeUnmount(() => {
  if (!hasImported) setPreviewLeads([])
})
</script>
