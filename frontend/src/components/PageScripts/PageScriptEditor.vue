<template>
  <!-- on this element, so it runs before the record page's own Cmd+S -->
  <div class="flex flex-col gap-4" @keydown="saveOnModS">
    <div
      v-if="isOldFormat"
      class="rounded-lg bg-surface-amber-2 px-3 py-2 text-p-base text-ink-amber-7"
    >
      {{
        __(
          'This script uses the old format. It still runs, but it is not checked.',
        )
      }}
    </div>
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
    <div class="flex flex-col gap-1.5">
      <span class="text-p-sm text-ink-gray-5">{{ __('Script') }}</span>
      <CodeEditor
        ref="editor"
        v-model="source"
        :extensions="extensions"
        :editable="!readOnly"
        :autofocus="!readOnly"
      >
        <CodeEditorContent class="script-code" />
      </CodeEditor>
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
        v-for="(problem, index) in problems"
        :key="index"
        type="button"
        class="flex items-start gap-2 rounded text-left text-p-base hover:bg-surface-gray-1"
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
      <Button
        v-if="builtIn"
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
      <Button
        v-else
        variant="solid"
        :label="saving ? __('Saving…') : __('Save')"
        :loading="saving"
        :disabled="!canSave"
        @click="save"
      />
    </div>
  </div>
</template>

<script setup>
import { isPageScriptSource } from '@/pageScripts'
import {
  getDiagnostics,
  getProblemNote,
} from '@/components/PageScripts/pageScripts'
import { lintGutter, setDiagnostics } from '@codemirror/lint'
import { EditorView } from '@codemirror/view'
import { useDebounceFn } from '@vueuse/core'
import { Button, Switch, TextInput, call, toast } from 'frappe-ui'
import {
  CodeEditor,
  CodeEditorContent,
  CodeKit,
  loadLanguage,
} from 'frappe-ui/code-editor'
import { computed, ref, shallowRef, watch } from 'vue'

const props = defineProps({
  doctype: { type: String, required: true },
  // a row from get_scripts with its script; a new script has no name
  row: { type: Object, required: true },
  // CRM's own record file: read only, and it has no row
  builtIn: { type: Boolean, default: false },
})
const emit = defineEmits(['saved', 'duplicate', 'back'])

// a new script, or a copy, has no name yet: Save makes a row
const isNew = !props.row.name
const initial = {
  name: props.row.name || props.row.suggestedName || '',
  enabled: props.row.enabled ?? true,
  script: props.row.script || '',
}
const name = ref(initial.name)
const enabled = ref(initial.enabled)
const source = ref(initial.script)
const isStandard = Boolean(props.row.is_standard)
const readOnly = isStandard || props.builtIn
const isOldFormat = computed(
  () => props.row.format === 'old' && !isPageScriptSource(source.value),
)

const isDirty = computed(
  () =>
    name.value !== initial.name ||
    enabled.value !== initial.enabled ||
    source.value !== initial.script,
)
defineExpose({ isDirty })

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
    const result = await call('crm.api.scripts.check_script', {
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
const status = computed(() => {
  if (props.builtIn)
    return { text: __('CRM runs this file before every script on the page.') }
  if (isOldFormat.value) {
    const text = __('Old format: this script is not checked.')
    return { text: summary.value ? `${text} ${summary.value}` : text }
  }
  if (checking.value && checkedSource === null) return { text: __('Checking…') }
  if (hasErrors.value)
    return { text: getProblemNote(problems.value), error: true }
  if (!problems.value.length && summary.value)
    return { text: `${__('No problems.')} ${summary.value}` }
  return null
})
const footerNote = computed(() => {
  if (readOnly)
    return isStandard ? __('Comes with CRM: duplicate it to change it.') : ''
  if (isOldFormat.value) return ''
  return checking.value ? __('Checking…') : __('Checked as you type')
})

const saving = ref(false)
const canSave = computed(
  () =>
    name.value.trim() &&
    (isNew || isDirty.value) &&
    !hasErrors.value &&
    !(checking.value && !isOldFormat.value),
)

async function save() {
  saving.value = true
  const newName = name.value.trim()
  try {
    const result = await call('crm.api.scripts.save_script', {
      doctype: props.doctype,
      view: 'Form',
      script: source.value,
      name: props.row.name || null,
      new_name: newName !== initial.name || isNew ? newName : null,
      enabled: enabled.value,
    })
    if (!result.saved) {
      problems.value = result.problems
      markLines()
      return
    }
    toast.success(__('Script saved'))
    emit('saved', result.name)
  } catch (error) {
    toast.error(toProblem(error).message)
  } finally {
    saving.value = false
  }
}

// Cmd+S right after typing waits for that text's check
async function saveOnModS(event) {
  const isModS =
    (event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 's'
  if (!isModS) return
  event.preventDefault()
  if (readOnly || saving.value) return
  if (checking.value && !isOldFormat.value) await check()
  if (canSave.value) save()
}

function toProblem(error) {
  const message =
    error?.messages?.[0] || error?.message || __('Could not check the script')
  return { level: 'error', message }
}
</script>

<style scoped>
.script-code {
  --code-max-height: min(50vh, 480px);
  min-height: 240px;
}
</style>
