<template>
  <!-- a file or pasted text, read in the browser; nothing is uploaded -->
  <div
    v-if="!list"
    class="mt-2"
    @dragover.prevent
    @drop.prevent="readFile($event.dataTransfer?.files?.[0])"
  >
    <div class="flex h-10 items-center gap-2">
      <span class="lucide-upload size-4 text-ink-gray-5" aria-hidden="true" />
      <span class="min-w-0 flex-1 truncate text-base text-ink-gray-7">
        {{ __('Drop a CSV list of people here') }}
      </span>
      <Button
        icon-left="lucide-file-spreadsheet"
        :label="__('Choose a file')"
        @click="picker.click()"
      />
      <Button
        variant="ghost"
        icon="lucide-x"
        :tooltip="__('Close')"
        :aria-label="__('Close')"
        @click="emit('close')"
      />
      <input
        ref="picker"
        type="file"
        class="hidden"
        accept=".csv,.txt,text/csv,text/plain"
        @change="readFile($event.target.files?.[0])"
      />
    </div>
    <Textarea
      v-model="pasted"
      class="mt-1"
      :rows="2"
      :placeholder="__('Or paste emails, one person a line: name, email, role')"
      :aria-label="__('Paste a list of people')"
      @paste="readPaste"
      @blur="readText(pasted, __('Pasted list'))"
    />
  </div>

  <div v-else class="mt-3">
    <div class="flex h-8 items-center gap-2 text-base">
      <span
        class="lucide-file-spreadsheet size-4 shrink-0 text-ink-gray-5"
        aria-hidden="true"
      />
      <span class="shrink-0 font-medium text-ink-gray-8">{{ list.name }}</span>
      <span class="min-w-0 flex-1 truncate text-ink-gray-5">
        {{ rowsLine }}
      </span>
    </div>
    <div
      v-for="row in rows"
      :key="row.index"
      class="flex h-10 items-center gap-3 text-base"
    >
      <Checkbox
        class="w-40 shrink-0"
        size="md"
        :label="row.name || nameOf(row.email) || __('No name')"
        :disabled="Boolean(row.why)"
        :model-value="!row.why && picks[row.index]"
        @update:model-value="picks[row.index] = $event"
      />
      <span
        class="min-w-0 flex-1 truncate"
        :class="row.why ? 'text-ink-gray-5' : 'text-ink-gray-8'"
      >
        {{ row.email || __('No email in the list') }}
      </span>
      <Badge
        v-if="row.why"
        :theme="row.email ? 'gray' : 'amber'"
        :label="row.why"
      />
      <span class="w-28 shrink-0 truncate text-ink-gray-6">
        {{ __(row.role) }}
      </span>
    </div>
    <div class="mt-2 flex items-center gap-2">
      <Button
        :disabled="!picked.length"
        :label="
          picked.length === 1
            ? __('Add 1 person')
            : __('Add {0} people', [picked.length])
        "
        @click="add"
      />
      <Button variant="ghost" :label="__('Not this list')" @click="reset" />
    </div>
  </div>
</template>

<script setup>
import { nameOf, parsePeople } from './team'
import { Badge, Button, Checkbox, Textarea, toast } from 'frappe-ui'
import { computed, nextTick, reactive, ref } from 'vue'

const props = defineProps({
  // emails already on the invite list
  listed: { type: Array, required: true },
})
const emit = defineEmits(['add', 'close'])

const picker = ref(null)
const pasted = ref('')
// { name, people }
const list = ref(null)
const picks = reactive({})

/* A row already listed, or with no email, cannot be ticked. */
const rows = computed(() =>
  (list.value?.people ?? []).map((person, index) => {
    const listed = Boolean(person.email) && props.listed.includes(person.email)
    const why = !person.email ? __('No email') : listed ? __('On the list') : ''
    return { ...person, index, why }
  }),
)
const picked = computed(() =>
  rows.value.filter((row) => !row.why && picks[row.index]),
)
const rowsLine = computed(() => {
  const count = rows.value.length
  return count === 1
    ? __('1 row · name, email and role read')
    : __('{0} rows · name, email and role read', [count])
})

async function readFile(file) {
  if (!file) return
  readText(await file.text(), file.name)
}

function readPaste() {
  // the pasted text lands in the model on the next tick
  nextTick(() => readText(pasted.value, __('Pasted list')))
}

function readText(text, name) {
  if (!text.trim()) return
  const people = parsePeople(text)
  if (!people.some((person) => person.email)) {
    toast.error(__('No email addresses found in this list'))
    return
  }
  for (const key of Object.keys(picks)) delete picks[key]
  people.forEach((person, index) => (picks[index] = Boolean(person.email)))
  list.value = { name, people }
}

function add() {
  emit(
    'add',
    picked.value.map(({ email, role }) => ({ email, role })),
  )
  emit('close')
}

function reset() {
  list.value = null
  pasted.value = ''
}
</script>
