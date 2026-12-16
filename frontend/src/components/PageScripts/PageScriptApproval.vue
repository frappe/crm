<!-- A page script save Flow waits on: the script's name, its page, and the change as a diff. -->
<template>
  <div class="flex flex-col gap-2.5">
    <div class="flex flex-wrap items-center gap-x-2 gap-y-1.5 text-base">
      <span class="min-w-0 truncate font-medium text-ink-gray-9">
        {{ title }}
      </span>
      <Badge :label="pageLabel" theme="gray" variant="subtle" />
      <Badge
        :label="isNew ? __('New script') : __('Changed')"
        :theme="isNew ? 'green' : 'gray'"
        variant="subtle"
      />
      <Badge
        v-if="save.enabled === false"
        :label="__('Off')"
        theme="gray"
        variant="subtle"
      />
      <span class="ms-auto shrink-0 text-sm" :class="state.class">
        {{ state.label }}
      </span>
    </div>
    <div
      v-if="loading"
      class="flex items-center gap-2 rounded-4 bg-surface-gray-2 px-3 py-2.5 text-base text-ink-gray-5"
    >
      <LoadingIndicator class="size-4 shrink-0" />
      {{ __('Reading the current script…') }}
    </div>
    <PageScriptDiff v-else :lines="diff.lines" :maxLines="maxLines" />
    <div class="flex items-center gap-3 text-base">
      <span
        class="min-w-0 flex-1 truncate"
        :class="checkNote.error ? 'text-ink-red-6' : 'text-ink-gray-6'"
        :title="checkNote.text"
      >
        {{ checkNote.text }}
      </span>
      <span v-if="!loading" class="shrink-0 text-sm text-ink-gray-5">
        {{ unread ? __('Could not read the saved script') : getDiffNote(diff) }}
      </span>
    </div>
  </div>
</template>

<script setup>
import { Badge, LoadingIndicator, call, frappeRequest } from 'frappe-ui'
import { computed, ref } from 'vue'
import PageScriptDiff from './PageScriptDiff.vue'
import { getDiffNote, getLineDiff } from './flowDraft'
import { getProblemNote } from './pageScripts'

const props = defineProps({
  // save_script's args as Flow sends them: { doctype, view, script, name?, new_name?, enabled? }
  save: { type: Object, required: true },
  // the call's approval state: { label, class }
  state: { type: Object, required: true },
  // lines the diff shows before it scrolls
  maxLines: { type: Number, default: 8 },
})

const view = props.save.view || 'Form'
const isNew = !props.save.name
const title = computed(() => {
  const { name, new_name: newName } = props.save
  if (name && newName && newName !== name) return `${name} → ${newName}`
  return newName || name || __('New script')
})
const pageLabel = __('{0} page', [
  String(props.save.doctype || '').replace(/^CRM /, ''),
])

const loading = ref(true)
// a changed script whose saved version could not be read: the diff shows it all as new
const unread = ref(false)
const before = ref('')
const check = ref(null)
const diff = computed(() => getLineDiff(before.value, props.save.script || ''))
const checkNote = computed(() => {
  if (!check.value) return { text: loading.value ? '' : __('Not checked.') }
  const { problems = [], summary = '' } = check.value
  const errors = getProblemNote(problems)
  if (errors) return { text: errors, error: true }
  return { text: [__('No problems.'), summary].join(' ').trim() }
})

async function load() {
  const { doctype, script, name, new_name: newName } = props.save
  const [rows, checked] = await Promise.all([
    isNew
      ? []
      : frappeRequest({
          url: 'crm.api.customize.get_scripts',
          method: 'GET',
          params: { doctype, view, with_script: true },
        }).catch(() => null),
    call('crm.api.customize.check_script', {
      doctype,
      view,
      script: script || '',
      name: name || null,
      new_name: newName || null,
    }).catch(() => null),
  ])
  const row = rows?.find((saved) => saved.name === name)
  unread.value = !isNew && !row
  before.value = row?.script || ''
  check.value = checked
  loading.value = false
}
load()
</script>
