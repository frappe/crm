<template>
  <div class="shrink-0 border-b px-5 py-3">
    <Alert
      theme="amber"
      :title="__('Someone else saved this record after you opened it')"
      :description="
        __(
          'Your changes are not saved. Reload to see theirs, or review both and merge.',
        )
      "
      :primaryAction="{ label: __('Review and merge'), onClick: openMerge }"
      :secondaryAction="{ label: __('Reload'), onClick: reload }"
    />
  </div>
  <Dialog v-model:open="showMerge" :title="__('Merge changes')" size="2xl">
    <template #default>
      <div class="flex flex-col gap-4">
        <p class="text-p-base text-ink-gray-7">
          {{
            __(
              'A field only one of you changed keeps that change. Pick a value where you both changed a field.',
            )
          }}
        </p>
        <div class="overflow-hidden rounded-4 border">
          <div
            class="grid h-8 grid-cols-[10rem_1fr_1fr_9rem] items-center gap-2 bg-surface-gray-2 px-3 text-sm text-ink-gray-5"
          >
            <span>{{ __('Field') }}</span>
            <span>{{ __('Theirs') }}</span>
            <span>{{ __('Yours') }}</span>
            <span>{{ __('Keep') }}</span>
          </div>
          <div
            v-for="row in rows"
            :key="row.fieldname"
            class="grid min-h-10 grid-cols-[10rem_1fr_1fr_9rem] items-center gap-2 border-t px-3 text-base"
          >
            <span class="truncate text-ink-gray-7">{{ __(row.label) }}</span>
            <span class="truncate" :class="valueClass(row.isTheirs)">
              {{ row.isTheirs ? display(row.theirs) : __('unchanged') }}
            </span>
            <span class="truncate" :class="valueClass(row.isMine)">
              {{ row.isMine ? display(row.mine) : __('unchanged') }}
            </span>
            <TabButtons
              v-if="row.clash"
              v-model="choices[row.fieldname]"
              :options="[
                { label: __('Theirs'), value: 'theirs' },
                { label: __('Yours'), value: 'mine' },
              ]"
            />
            <span v-else class="text-sm text-ink-gray-5">
              {{ __('merged') }}
            </span>
          </div>
        </div>
      </div>
    </template>
    <template #actions>
      <div class="flex justify-end gap-2">
        <Button :label="__('Close')" @click="showMerge = false" />
        <Button
          variant="solid"
          :label="__('Save merged')"
          :loading="document.save.loading"
          @click="saveMerged"
        />
      </div>
    </template>
  </Dialog>
</template>

<script setup>
import { useDocument } from '@/data/document'
import { getConflictRows } from '@/utils/recordPage'
import { Alert, Dialog, TabButtons, call, toast } from 'frappe-ui'
import { ref } from 'vue'

const props = defineProps({
  meta: { type: Object, required: true },
  doctype: { type: String, required: true },
  name: { type: String, required: true },
})

const { document } = useDocument(props.doctype, props.name)

const showMerge = ref(false)
const theirs = ref(null)
const rows = ref([])
const choices = ref({})

async function reload() {
  document.conflict = null
  await document.reload()
}

async function openMerge() {
  const { doctype, name } = document.doc
  try {
    theirs.value = await call('frappe.client.get', { doctype, name })
  } catch (error) {
    toast.error(error.messages?.[0] || __('Could not load the saved record'))
    return
  }
  rows.value = getConflictRows(props.meta, {
    original: document.originalDoc,
    mine: document.doc,
    theirs: theirs.value,
  })
  choices.value = Object.fromEntries(
    rows.value.filter((row) => row.clash).map((row) => [row.fieldname, 'mine']),
  )
  showMerge.value = true
}

// The saved record becomes the base, so only the kept changes of mine are sent.
function saveMerged() {
  const merged = { ...theirs.value }
  for (const row of rows.value) {
    const keepMine = row.clash
      ? choices.value[row.fieldname] === 'mine'
      : row.isMine
    if (keepMine) merged[row.fieldname] = row.mine
  }
  document.originalDoc = JSON.parse(JSON.stringify(theirs.value))
  document.doc = merged
  document.save.submit(null, {
    onSuccess: () => (showMerge.value = false),
  })
}

function display(value) {
  if (value === null || value === undefined || value === '') return '—'
  if (Array.isArray(value)) return __('{0} rows', [value.length])
  return String(value)
}

function valueClass(changed) {
  return changed ? 'text-ink-gray-8' : 'text-ink-gray-4'
}
</script>
