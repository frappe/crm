<!-- CRM Fields Layout tabs drawn through the field kit's FormLayout, for Details, a form
     in a dialog or a grid row. `source` says whose record it is and where its events go. -->
<template>
  <div ref="root" class="min-w-0">
    <FormLayout
      v-model:doc="formDoc"
      v-model:tab="tab"
      v-model:sections="sections"
      :layout="layout"
      :doctype="doctype"
      :class="flat ? FLAT : ''"
      @update:activeTab="(identity) => emit('activeTab', identity)"
    />
  </div>
</template>

<script setup>
import { provideFieldKit } from '@/fieldKit/adapter'
import { childMetasOf } from '@/fieldKit/fieldNode'
import { registerLanding } from '@/fieldKit/landing'
import { toFormLayout } from '@/fieldKit/formLayout'
import { getMeta } from '@/stores/meta'
import { usersStore } from '@/stores/users'
import { FormLayout, landOnField } from '@framework/ui/FormLayout'
import { computed, onBeforeUnmount, onMounted, ref } from 'vue'

const props = defineProps({
  tabs: { type: Array, default: () => [] },
  doctype: { type: String, default: '' },
  /**
   * The form's record and events: `document` (`doc`, `fieldPropertyOverrides`,
   * `lockedFields`, `fieldHtmlMap`), `onChange`, `onButton`, `gridEvents`,
   * `titles`, `record` (a saved record's address), `enriched` and `readOnly`.
   */
  source: { type: Object, required: true },
  preview: { type: Boolean, default: false },
  /** No card: the tabs are a full-width row, sections are split by lines only. */
  flat: { type: Boolean, default: false },
})

const emit = defineEmits(['activeTab'])

const tab = defineModel('tab', { type: String, default: '' })
const sections = ref({})

const FLAT = [
  '!rounded-none !border-0',
  "[&_[role='tablist']]:sticky [&_[role='tablist']]:top-0 [&_[role='tablist']]:z-10 [&_[role='tablist']]:bg-surface-base [&_[role='tablist']]:min-h-[45px] [&_[role='tablist']]:gap-7.5 [&_[role='tablist']]:px-5 [&_[role='tablist']]:border-b",
  '[&_.sections]:!my-0 [&_.sections]:mx-auto [&_.sections]:w-full [&_.sections]:max-w-3xl [&_.sections]:px-5 [&_.sections]:py-6',
  '[&_.section-header]:!px-0 [&_.section-body]:!px-0 [&_.section-description]:!px-0',
].join(' ')

const { document } = props.source
const { formDoc } = provideFieldKit({
  document,
  titles: props.source.titles,
  onChange: props.source.onChange,
})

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
    lockedFields: props.source.readOnly?.()
      ? { has: () => true }
      : document.lockedFields,
    fieldHtml: document.fieldHtmlMap,
    enriched: props.source.enriched?.value,
    childMetas: childMetasOf(layoutFields(props.tabs), doctypesMeta),
    users: users.data?.crmUsers?.map((user) => user.name) || [],
    record: props.source.record,
    onButton: props.source.onButton,
    gridEvents: props.source.gridEvents,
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
