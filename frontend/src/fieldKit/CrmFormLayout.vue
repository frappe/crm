<!-- CRM Fields Layout tabs drawn through the field kit's FormLayout, for Details, a form
     in a dialog or a grid row. Its source (see formSource.js) says whose record it is and
     where its events go. -->
<template>
  <div ref="root" class="min-w-0">
    <FormLayout
      v-model:doc="formDoc"
      v-model:tab="tab"
      v-model:sections="sections"
      :layout="layout"
      :doctype="doctype"
      :class="flat ? FLAT : ''"
    />
  </div>
</template>

<script setup>
import { provideFieldKit } from '@/fieldKit/adapter'
import { childMetasOf } from '@/fieldKit/fieldNode'
import { registerLanding } from '@/fieldKit/landing'
import { toFormLayout } from '@/fieldKit/formLayout'
import { useFormSource } from '@/fieldKit/formSource'
import { getMeta } from '@/stores/meta'
import { usersStore } from '@/stores/users'
import {
  FormLayout,
  RecordLinkKey,
  landOnField,
} from '@framework/ui/FormLayout'
import { computed, onBeforeUnmount, onMounted, provide, ref } from 'vue'

// FieldLayout's props
const props = defineProps({
  tabs: { type: Array, default: () => [] },
  data: { type: Object, default: () => ({}) },
  doctype: { type: String, default: '' },
  docname: { type: String, default: '' },
  isGridRow: { type: Boolean, default: false },
  preview: { type: Boolean, default: false },
  context: { type: Object, default: null },
  flat: { type: Boolean, default: false },
})

const tab = defineModel('tab', { type: String, default: '' })
const sections = ref({})

const FLAT = [
  '!rounded-none !border-0',
  "[&_[role='tablist']]:sticky [&_[role='tablist']]:top-0 [&_[role='tablist']]:z-10 [&_[role='tablist']]:bg-surface-base [&_[role='tablist']]:min-h-[45px] [&_[role='tablist']]:gap-7.5 [&_[role='tablist']]:px-5 [&_[role='tablist']]:border-b",
  '[&_.sections]:!my-0 [&_.sections]:mx-auto [&_.sections]:w-full [&_.sections]:max-w-3xl [&_.sections]:px-5 [&_.sections]:py-6',
  '[&_.section-header]:!px-0 [&_.section-body]:!px-0 [&_.section-description]:!px-0',
].join(' ')

const source = useFormSource(props)
const { document } = source
const { formDoc } = provideFieldKit({
  document,
  titles: source.titles,
  onChange: source.onChange,
})
// a Link opens its record only from a saved record's form: leaving a dialog or a row would drop its edits
if (!source.record || props.isGridRow) provide(RecordLinkKey, null)

const { doctypesMeta } = getMeta(props.doctype)
const { users } = usersStore()

const layout = computed(() => {
  const overrides = document.fieldPropertyOverrides || {}
  return toFormLayout(props.tabs, {
    doc: document.doc || {},
    doctype: props.doctype,
    preview: props.preview,
    overrides,
    containerOverrides: overrides,
    parent: source.parent?.value,
    lockedFields: source.readOnly?.()
      ? { has: () => true }
      : document.lockedFields,
    fieldHtml: document.fieldHtmlMap,
    enriched: source.enriched?.value,
    childMetas: childMetasOf(layoutFields(props.tabs), doctypesMeta),
    users: users.data?.crmUsers?.map((user) => user.name) || [],
    record: source.record,
    onButton: source.onButton,
    gridEvents: source.gridEvents,
  })
})

// a page script's `fields.focus` lands on the field here: its tab first, then its cell
const root = ref(null)
let unregister = () => {}
onMounted(() => {
  unregister = registerLanding(document, (fieldname) =>
    landOnField(layout.value, fieldname, {
      root: root.value,
      showTab: (identity) => (tab.value = identity),
    }),
  )
})
onBeforeUnmount(() => unregister())

function layoutFields(tabs) {
  return tabs.flatMap((t) =>
    (t.sections || []).flatMap((section) =>
      (section.columns || []).flatMap((column) =>
        (column.fields || []).filter((field) => field?.fieldname),
      ),
    ),
  )
}
</script>
