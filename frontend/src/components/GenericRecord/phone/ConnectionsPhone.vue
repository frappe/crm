<!-- A phone record's Connections: each linking doctype's records as phone rows, then a quiet "+ New …" row. -->
<template>
  <div class="flex flex-col pb-10">
    <section v-for="group in groups" :key="group.doctype" class="flex flex-col">
      <div class="flex items-center gap-2 px-4 pb-2 pt-4">
        <h3 class="truncate text-sm text-ink-gray-5">
          {{ __(group.doctype) }}
        </h3>
        <span class="text-sm tabular-nums text-ink-gray-4">
          {{ group.records.length }}
        </span>
      </div>
      <div
        class="flex flex-col divide-y divide-outline-gray-1 border-b border-outline-gray-1"
      >
        <RouterLink
          v-for="record in group.records"
          :key="record.reference_docname"
          :to="record.route"
          class="flex min-h-15 items-center gap-3 px-4 py-2.5 hover:bg-surface-gray-1"
        >
          <div class="flex min-w-0 flex-1 flex-col gap-1">
            <span class="truncate text-base-medium text-ink-gray-9">
              {{ record.title }}
            </span>
            <span
              v-if="record.title !== record.reference_docname"
              class="truncate text-sm text-ink-gray-6"
            >
              {{ record.reference_docname }}
            </span>
          </div>
          <span
            class="lucide-chevron-right size-4 shrink-0 text-ink-gray-4"
            aria-hidden="true"
          />
        </RouterLink>
      </div>
      <button
        v-if="getNewValues(group.doctype)"
        type="button"
        class="flex h-12 items-center gap-2 px-4 text-start text-base text-ink-gray-6 hover:bg-surface-gray-1"
        @click="create(group.doctype)"
      >
        <span class="lucide-plus size-4" aria-hidden="true" />
        {{ __('New {0}', [__(group.doctype)]) }}
      </button>
    </section>
  </div>
</template>

<script setup>
import { createDocument } from '@/composables/document'
import { hasCreatePermission } from '@/data/createPermission'
import { getMeta } from '@/stores/meta'
import { canCreateRecord, getNewLinkedValues } from '@/utils/recordPagePhone'
import { watch } from 'vue'

const props = defineProps({
  /** groupConnections' `[{ doctype, records }]`. */
  groups: { type: Array, required: true },
  doctype: { type: String, required: true },
  name: { type: String, required: true },
})

const emit = defineEmits(['created'])

// each linking doctype's meta tells which field points back here
const metas = {}
watch(
  () => props.groups.map((group) => group.doctype),
  (doctypes) =>
    doctypes.forEach(
      (doctype) => (metas[doctype] ??= getMeta(doctype).doctypeMeta),
    ),
  { immediate: true },
)

// "+ New" shows where the user may create the linking doctype's records
function getNewValues(doctype) {
  const meta = metas[doctype]?.value
  const values = getNewLinkedValues(meta?.fields, props.doctype, props.name)
  if (!values || !canCreateRecord(hasCreatePermission(doctype), meta)) {
    return null
  }
  return values
}

function create(doctype) {
  createDocument(doctype, getNewValues(doctype), null, () => emit('created'))
}
</script>
