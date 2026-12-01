<!-- A phone record's Connections, or a linkedList tab's one group: each linking doctype's records as phone rows, then a quiet "+ New …" row. -->
<template>
  <div class="flex flex-col pb-10">
    <section v-for="group in groups" :key="group.doctype" class="flex flex-col">
      <div class="flex items-center gap-2 px-4 pb-2 pt-4">
        <h3 class="truncate text-sm text-ink-gray-5">
          {{ __(group.doctype) }}
        </h3>
        <span
          v-if="group.records.length"
          class="text-sm tabular-nums text-ink-gray-4"
        >
          {{ group.total ?? group.records.length }}
        </span>
      </div>
      <p
        v-if="!group.records.length"
        class="px-4 pb-4 text-base text-ink-gray-5"
      >
        {{
          __('No {0} linked to this record', [__(group.label || group.doctype)])
        }}
      </p>
      <div
        class="flex flex-col divide-y divide-outline-gray-1 border-b border-outline-gray-1"
      >
        <component
          :is="record.route ? RouterLink : 'div'"
          v-for="record in group.records"
          :key="record.reference_docname"
          v-bind="record.route ? { to: record.route } : {}"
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
            v-if="record.route"
            class="lucide-chevron-right size-4 shrink-0 text-ink-gray-4"
            aria-hidden="true"
          />
        </component>
      </div>
      <button
        v-if="group.loadMore && group.records.length < group.total"
        type="button"
        class="flex h-12 items-center justify-center border-b border-outline-gray-1 text-base text-ink-gray-6 hover:bg-surface-gray-1"
        @click="group.loadMore()"
      >
        {{ __('Load more') }}
      </button>
      <button
        v-if="getNewValues(group)"
        type="button"
        class="flex h-12 items-center gap-2 px-4 text-start text-base text-ink-gray-6 hover:bg-surface-gray-1"
        @click="create(group)"
      >
        <span class="lucide-plus size-4" aria-hidden="true" />
        {{ __('New {0}', [__(group.label || group.doctype)]) }}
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
import { RouterLink } from 'vue-router'

const props = defineProps({
  /**
   * groupConnections' `[{ doctype, records }]`. A group may also carry its
   * `total`, a `loadMore()`, the `newValues` that link a new record here and
   * `canCreate` from its list response (else create permission is asked),
   * and a `create()` that replaces Quick Entry.
   */
  groups: { type: Array, required: true },
  /** This record, for the link "+ New" fills when a group has no `newValues`. */
  doctype: { type: String, default: null },
  name: { type: String, default: null },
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
function getNewValues({ doctype, newValues, canCreate }) {
  const meta = metas[doctype]?.value
  const values =
    newValues || getNewLinkedValues(meta?.fields, props.doctype, props.name)
  const allowed = canCreate ?? hasCreatePermission(doctype)
  if (!values || !canCreateRecord(allowed, meta)) {
    return null
  }
  return values
}

function create(group) {
  if (group.create) return group.create()
  createDocument(group.doctype, getNewValues(group), null, () =>
    emit('created'),
  )
}
</script>
