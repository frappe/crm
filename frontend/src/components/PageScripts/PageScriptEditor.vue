<template>
  <!-- on this element, so it runs before the record page's own Cmd+S -->
  <div class="flex flex-col gap-4" @keydown="saveOnModS">
    <Alert
      v-if="isOldFormat"
      theme="amber"
      :title="__('Old format: it still runs, but it is not checked.')"
    />
    <div class="flex items-end gap-4">
      <TextInput
        v-model="name"
        class="flex-1"
        :label="__('Name')"
        :placeholder="__('Such as Lost reason required')"
        :disabled="readOnly"
        :aria-label="__('Name')"
      />
      <Switch
        v-if="!builtIn"
        v-model="enabled"
        class="h-7"
        :label="__('Enabled')"
        :disabled="isStandard"
      />
    </div>
    <PageScriptFlow
      v-if="flowOn"
      :noun="noun"
      :isNew="isNew"
      :chat="flow.chat"
      :status="flow.status.value"
      :steps="flow.turn.value.steps"
      :draftHasErrors="draftHasErrors"
      :autofocus="askFlowFirst"
      @ask="askFlow"
      @stop="flow.chat.stop"
      @open-in-flow="flow.chat.openInFlow"
    />
    <div class="flex flex-col gap-1.5">
      <div class="flex items-center justify-between gap-3">
        <span class="text-p-sm text-ink-gray-5">
          {{ draft ? __("Script · Flow's draft") : __('Script') }}
        </span>
        <span v-if="scriptNote" class="text-p-sm text-ink-gray-5">
          {{ scriptNote }}
        </span>
      </div>
      <PageScriptDiff v-if="draft" :lines="draft.diff.lines" />
      <!-- kept while a draft shows, so Keep draft is one more edit Ctrl+Z can undo -->
      <div v-show="!draft" :class="{ 'opacity-60': flowWorking }">
        <CodeEditor
          ref="editor"
          v-model="source"
          :extensions="extensions"
          :editable="!readOnly && !flowWorking"
          :autofocus="!readOnly && !askFlowFirst"
        >
          <CodeEditorContent class="script-code" />
        </CodeEditor>
      </div>
    </div>
    <div class="flex min-h-5 flex-col gap-1.5">
      <p
        v-if="status"
        class="text-p-base"
        :class="status.error ? 'text-ink-red-6' : 'text-ink-gray-6'"
      >
        {{ status.text }}
      </p>
      <button
        v-for="(problem, index) in shownProblems"
        :key="index"
        type="button"
        class="flex items-start gap-2 rounded-4 text-left text-p-base hover:bg-surface-gray-1"
        :disabled="Boolean(draft)"
        @click="goToLine(problem.line)"
      >
        <span
          class="mt-0.5 size-4 shrink-0"
          :class="
            problem.level === 'error'
              ? 'lucide-circle-x text-ink-red-6'
              : 'lucide-triangle-alert text-ink-amber-4'
          "
        />
        <span class="flex-1 text-ink-gray-8">{{ problem.message }}</span>
        <span v-if="problem.line" class="shrink-0 text-ink-gray-5">
          {{ __('Line {0}', [problem.line]) }}
        </span>
      </button>
    </div>
    <div class="flex items-center justify-between gap-3">
      <span class="text-p-sm text-ink-gray-5">
        {{ footerNote }}
      </span>
      <div v-if="draft" class="flex gap-2">
        <Button variant="subtle" :label="__('Discard')" @click="discardDraft" />
        <Button variant="solid" :label="__('Keep draft')" @click="keepDraft" />
      </div>
      <Button
        v-else-if="builtIn"
        variant="subtle"
        :label="__('Back to all scripts')"
        @click="emit('back')"
      />
      <Button
        v-else-if="isStandard"
        variant="solid"
        :label="__('Duplicate')"
        iconLeft="lucide-copy-plus"
        @click="emit('duplicate', { name, script: source })"
      />
      <span
        v-else-if="saveStatus"
        class="text-p-sm"
        :class="saveStatus.error ? 'text-ink-red-6' : 'text-ink-gray-5'"
        role="status"
      >
        {{ saveStatus.text }}
      </span>
    </div>
  </div>
</template>

<script setup>
import {
  answerApproval,
  askFlow as paletteChat,
  canAskFlow,
} from '@/components/FlowChat/askFlow'
import PageScriptDiff from '@/components/PageScripts/PageScriptDiff.vue'
import PageScriptFlow from '@/components/PageScripts/PageScriptFlow.vue'
import {
  getDiffNote,
  getLineDiff,
  useFlowDraft,
} from '@/components/PageScripts/flowDraft'
import {
  getDiagnostics,
  getProblemNote,
  getSaveStatus,
} from '@/components/PageScripts/pageScripts'
import {
  getApprovalAnswer,
  getProposed,
  isEdited,
  isWaitingOn,
} from '@/components/PageScripts/paletteSave'
import { isPageScriptSource } from '@/pageScripts'
import { lintGutter, setDiagnostics } from '@codemirror/lint'
import { EditorView } from '@codemirror/view'
import { useDebounceFn } from '@vueuse/core'
import { Alert, Button, Switch, TextInput, call, toast } from 'frappe-ui'
import {
  CodeEditor,
  CodeEditorContent,
  CodeKit,
  loadLanguage,
} from 'frappe-ui/code-editor'
import { computed, onBeforeUnmount, ref, shallowRef, watch } from 'vue'

const props = defineProps({
  doctype: { type: String, required: true },
  // "Lead", for the page's name in text
  noun: { type: String, required: true },
  // a row from get_scripts with its script; a new script has no name
  row: { type: Object, required: true },
  // CRM's own record file: read only, and it has no row
  builtIn: { type: Boolean, default: false },
  // opened from "Write with Flow": the request field takes the focus
  askFlowFirst: { type: Boolean, default: false },
  // a save Flow waits on in the palette, { callId, save }: it shows as Flow's draft
  paletteSave: { type: Object, default: null },
})
const emit = defineEmits(['saved', 'duplicate', 'back'])

// what the row holds now; a new script, or a copy, has no row until its first save
const saved = ref({
  rowName: props.row.name || null,
  name: props.row.name || props.row.suggestedName || '',
  enabled: props.row.enabled ?? true,
  script: props.row.script || '',
})
const isNew = computed(() => !saved.value.rowName)
const name = ref(saved.value.name)
const enabled = ref(saved.value.enabled)
const source = ref(saved.value.script)
const isStandard = Boolean(props.row.is_standard)
const readOnly = isStandard || props.builtIn
const isOldFormat = computed(
  () => props.row.format === 'old' && !isPageScriptSource(source.value),
)

const isDirty = computed(
  () =>
    name.value.trim() !== saved.value.name ||
    enabled.value !== saved.value.enabled ||
    source.value !== saved.value.script,
)

// Flow writes a draft; Keep draft puts it in the script, which then saves. A save Flow
// asks for waits on the palette's approval card, then the editor takes what it saved.
const flow = useFlowDraft(props.doctype)
const flowOn = computed(() => canAskFlow.value && !readOnly)
// the palette's call whose save Flow runs after Keep draft approved it
const flowSaving = ref(null)
const flowWorking = computed(
  () => flow.status.value === 'working' || Boolean(flowSaving.value),
)
const draft = shallowRef(null)
const draftHasErrors = computed(() =>
  Boolean(draft.value?.problems.some((problem) => problem.level === 'error')),
)
onBeforeUnmount(flow.chat.dispose)

watch(flow.status, (status) => {
  if (status !== 'answered') return
  if (flow.turn.value.saved) takeFlowSave(flow.turn.value.saved)
  const found = flow.turn.value.draft
  if (!found) return
  const renames = Boolean(found.name) && found.name !== name.value.trim()
  if (found.script === source.value && !renames) return
  draft.value = {
    ...found,
    name: renames ? found.name : null,
    // the Name field shows the draft's name until it is kept or dropped
    previousName: name.value,
    diff: getLineDiff(source.value, found.script),
  }
  if (renames) name.value = found.name
})

function discardDraft() {
  const { approval } = draft.value || {}
  dropDraft()
  if (approval) answerPalette(approval.callId, getApprovalAnswer('discard'))
}

// the Name field and the switch go back to the script's own, unless the user changed them
function dropDraft() {
  const {
    name: draftName,
    previousName,
    previousEnabled,
    approval,
  } = draft.value || {}
  // a name typed over the draft's stays
  if (draftName && name.value === draftName) name.value = previousName
  if (approval && enabled.value === approval.proposed.enabled)
    enabled.value = previousEnabled
  draft.value = null
}

// Flow's save from the palette, as a draft: Keep draft and Discard answer its approval
function showPaletteDraft({ callId, save }) {
  if (!isWaitingOn(callId)) return
  const script = save.script ?? source.value
  const proposed = getProposed(save, {
    name: name.value.trim(),
    enabled: enabled.value,
  })
  draft.value = {
    script,
    name: proposed.name !== name.value.trim() ? proposed.name : null,
    previousName: name.value,
    previousEnabled: enabled.value,
    problems: [],
    summary: '',
    checking: true,
    diff: getLineDiff(source.value, script),
    approval: { callId, proposed, save },
  }
  name.value = proposed.name
  enabled.value = proposed.enabled
  checkPaletteDraft(draft.value)
}
if (props.paletteSave) showPaletteDraft(props.paletteSave)

async function checkPaletteDraft(shown) {
  const { save } = shown.approval
  const result = await call('crm.api.customize.check_script', {
    doctype: props.doctype,
    view: 'Form',
    script: shown.script,
    name: save.name || null,
    new_name: save.new_name || null,
  }).catch((error) => ({ problems: [toProblem(error)], summary: '' }))
  if (draft.value !== shown) return
  draft.value = { ...shown, ...result, checking: false }
}

// answered elsewhere, such as Flow's panel: the draft has nothing left to answer
watch(
  () => draft.value?.approval && isWaitingOn(draft.value.approval.callId),
  (waiting) => waiting === false && dropDraft(),
)

async function answerPalette(callId, answer) {
  try {
    await answerApproval(callId, answer)
    return true
  } catch (error) {
    toast.error(
      error?.messages?.[0] || __('Could not send your answer to Flow'),
    )
    return false
  }
}

function takeFlowSave({ rowName, script, enabled: isEnabled }) {
  const view = editor.value?.editor
  if (view && script !== source.value)
    view.dispatch({
      changes: { from: 0, to: view.state.doc.length, insert: script },
      userEvent: 'input.flow',
    })
  else source.value = script
  name.value = rowName
  if (isEnabled !== null) enabled.value = Boolean(isEnabled)
  saved.value = { rowName, name: rowName, enabled: enabled.value, script }
  emit('saved', rowName)
}

function askFlow(request) {
  discardDraft()
  flow.ask(request, {
    name: name.value,
    script: source.value,
    isNew: isNew.value,
  })
}

async function keepDraft() {
  const view = editor.value?.editor
  if (!view || !draft.value) return
  const { approval, script } = draft.value
  view.dispatch({
    changes: { from: 0, to: view.state.doc.length, insert: script },
    userEvent: 'input.flow',
  })
  draft.value = null
  view.focus()
  if (approval) return keepPaletteDraft(approval)
  saveNow()
}

// As Flow wrote it, Flow saves it once approved; with the user's changes the editor saves
// it, and Flow is told so in place of its save.
async function keepPaletteDraft({ callId, proposed }) {
  const edited = isEdited(proposed, {
    name: name.value,
    enabled: enabled.value,
  })
  if (edited) {
    await answerPalette(callId, getApprovalAnswer('keep', true))
    return saveNow()
  }
  flowSaving.value = callId
  if (!(await answerPalette(callId, getApprovalAnswer('keep')))) {
    // the approval still waits in the palette; the kept script saves here as any edit
    flowSaving.value = null
  }
}

watch(
  () => paletteChat.savedPageScript,
  (savedScript) => {
    if (!flowSaving.value || savedScript?.callId !== flowSaving.value) return
    flowSaving.value = null
    takeFlowSave({
      rowName: savedScript.rowName,
      script: source.value,
      enabled: enabled.value,
    })
  },
)
// a run that ended without the save (the check failed, a gate refused it) leaves the
// kept script in the editor, where it saves as any edit once it can
watch(
  () => paletteChat.status,
  (status) => {
    if (flowSaving.value && status !== 'working') flowSaving.value = null
  },
)

defineExpose({
  // the dialog saves what it can before it leaves, then asks about the rest
  saveNow: () => saveNow(),
  isDirty: computed(() => {
    // Flow saves it, open or not
    if (flowSaving.value) return false
    // the draft still waits in the palette; only the user's own changes are lost
    const approval = draft.value?.approval
    if (approval)
      return isEdited(approval.proposed, {
        name: name.value,
        enabled: enabled.value,
      })
    return isDirty.value || Boolean(draft.value) || flowWorking.value
  }),
})

const language = shallowRef([])
loadLanguage('javascript')
  .then((extension) => (language.value = [extension]))
  .catch((error) => console.error(error))
const extensions = computed(() => [
  CodeKit.configure({ lineNumbers: {}, autocompletion: false }),
  lintGutter(),
  ...language.value,
])

const editor = ref(null)
const problems = ref([])
const summary = ref(props.row.summary || '')
const checking = ref(false)
let checkedSource = null

async function check() {
  if (props.builtIn || isOldFormat.value) return
  const script = source.value
  checking.value = true
  try {
    const result = await call('crm.api.customize.check_script', {
      doctype: props.doctype,
      view: 'Form',
      script,
    })
    // a newer check is on its way
    if (script !== source.value) return
    checkedSource = script
    problems.value = result.problems
    summary.value = result.summary
    markLines()
  } catch (error) {
    if (script === source.value) problems.value = [toProblem(error)]
  } finally {
    if (script === source.value) checking.value = false
  }
}
const checkSoon = useDebounceFn(check, 400)
watch(source, () => {
  checking.value = !props.builtIn && !isOldFormat.value
  checkSoon()
})
if (!readOnly && !isOldFormat.value) check()

function markLines() {
  const view = editor.value?.editor
  if (!view) return
  const diagnostics = getDiagnostics(view.state.doc, problems.value)
  view.dispatch(setDiagnostics(view.state, diagnostics))
}

function goToLine(line) {
  const view = editor.value?.editor
  if (!view || !line) return
  const { from } = view.state.doc.line(
    Math.min(line, view.state.doc.lines || 1),
  )
  view.dispatch({
    selection: { anchor: from },
    effects: EditorView.scrollIntoView(from, { y: 'center' }),
  })
  view.focus()
}

const hasErrors = computed(() =>
  problems.value.some((problem) => problem.level === 'error'),
)
const shownProblems = computed(() =>
  draft.value ? draft.value.problems : problems.value,
)
const scriptNote = computed(() => {
  if (draft.value) return getDiffNote(draft.value.diff)
  return flowWorking.value ? __('Locked while Flow works') : ''
})
const status = computed(() => {
  if (draft.value) {
    if (draft.value.checking) return { text: __('Checking…') }
    if (draftHasErrors.value)
      return { text: getProblemNote(draft.value.problems), error: true }
    return { text: [__('No problems.'), draft.value.summary].join(' ').trim() }
  }
  if (props.builtIn)
    return { text: __('CRM runs this file before every script on the page.') }
  // the alert above says it is not checked
  if (isOldFormat.value) return summary.value ? { text: summary.value } : null
  if (checking.value && checkedSource === null) return { text: __('Checking…') }
  if (hasErrors.value)
    return { text: getProblemNote(problems.value), error: true }
  if (!problems.value.length && summary.value)
    return { text: `${__('No problems.')} ${summary.value}` }
  return null
})
const footerNote = computed(() => {
  if (draft.value) return __('Nothing changes until you keep the draft')
  if (flowSaving.value) return __('Approved: Flow saves the script')
  if (flowWorking.value) return __('Flow has not changed your script')
  if (readOnly)
    return isStandard ? __('Comes with CRM: duplicate it to change it.') : ''
  if (isOldFormat.value) return ''
  return checking.value ? __('Checking…') : __('Checked as you type')
})

// it saves on its own: a second after the last change, once the check passes and it has a name
const SAVE_DELAY = 1000
const saving = ref(false)
const saveError = ref('')
const hasChanges = computed(() => isNew.value || isDirty.value)
const canSave = computed(
  () =>
    Boolean(name.value.trim()) &&
    hasChanges.value &&
    !hasErrors.value &&
    !(checking.value && !isOldFormat.value) &&
    !draft.value &&
    !flowWorking.value,
)
const saveSoon = useDebounceFn(() => canSave.value && save(), SAVE_DELAY)
watch([source, name, enabled], () => (saveError.value = ''))
watch([source, name, enabled, canSave], () => {
  if (canSave.value && !readOnly) saveSoon()
})

const saveStatus = computed(() => {
  // a draft, or a save Flow waits on, speaks for itself
  if (readOnly || draft.value || flow.state.approval) return null
  return getSaveStatus({
    saving: saving.value,
    pending: hasChanges.value,
    failed: saveError.value,
    hasName: Boolean(name.value.trim()),
    hasErrors: hasErrors.value,
  })
})

async function save() {
  if (saving.value) return
  saving.value = true
  const values = {
    name: name.value.trim(),
    enabled: enabled.value,
    script: source.value,
  }
  const { rowName } = saved.value
  let isSaved = false
  try {
    const result = await call('crm.api.customize.save_script', {
      doctype: props.doctype,
      view: 'Form',
      script: values.script,
      name: rowName,
      new_name: values.name !== rowName ? values.name : null,
      enabled: values.enabled,
    })
    if (!result.saved) {
      problems.value = result.problems
      markLines()
      return
    }
    saved.value = { ...values, rowName: result.name }
    isSaved = true
    emit('saved', result.name)
  } catch (error) {
    saveError.value = toProblem(error).message
  } finally {
    saving.value = false
    // a change made while this save was on its way
    if (isSaved && canSave.value) saveSoon()
  }
}

// Cmd+S, Keep draft and leaving the editor save at once, after the check of the latest text
async function saveNow() {
  if (readOnly || saving.value) return
  if (checking.value && !isOldFormat.value) await check()
  if (canSave.value) await save()
}

async function saveOnModS(event) {
  const isModS =
    (event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 's'
  if (!isModS) return
  event.preventDefault()
  saveNow()
}

function toProblem(error) {
  const message =
    error?.messages?.[0] || error?.message || __('Could not check the script')
  return { level: 'error', message }
}
</script>

<style scoped>
.script-code {
  /* a short screen keeps the whole dialog in view */
  --code-max-height: min(50vh, 480px);
  min-height: min(240px, 25vh);
}
</style>
