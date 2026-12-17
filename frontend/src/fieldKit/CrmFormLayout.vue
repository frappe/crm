<!-- CRM Fields Layout tabs drawn through the field kit's FormLayout, for Details or a form
     in a dialog. Its source (see formSource.js) says whose record it is and
     where its events go. -->
<template>
  <div ref="root" class="min-w-0">
    <!-- a record page's Details: a right-click on a field, a section or a table's header opens its menu -->
    <component
      :is="flat ? FieldsContextMenu : Bare"
      :doctype="doctype"
      part="Details"
      :isOnValue="(target) => !target.closest('[data-slot=label]')"
      :getSection="getSection"
      :getSectionGroups="getSectionMenu"
      :emptyGroups="detailsMenu"
    >
      <FormLayout
        v-model:doc="formDoc"
        v-model:tab="tab"
        v-model:sections="sections"
        :layout="layout"
        :doctype="doctype"
        :class="flat ? FLAT : ''"
      />
    </component>
  </div>
</template>

<script setup>
import FieldsContextMenu from '@/components/ContextMenu/FieldsContextMenu.vue'
import {
  editSectionItem,
  getDetailsGroups,
  getSectionGroups,
  useRecordMenu,
} from '@/components/ContextMenu/recordMenu'
import { provideFieldKit } from '@/fieldKit/adapter'
import { childMetasOf } from '@/fieldKit/fieldNode'
import { registerLanding } from '@/fieldKit/landing'
import { toFormLayout } from '@/fieldKit/formLayout'
import { layoutFieldsOf } from '@/utils/fieldTransforms'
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
  preview: { type: Boolean, default: false },
  context: { type: Object, default: null },
  placeholder: { type: Object, default: null },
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
const { doctypesMeta } = getMeta(props.doctype)
const { formDoc } = provideFieldKit({
  document,
  titles: source.titles,
  onChange: source.onChange,
  onRowAdd: source.onRowAdd,
  onRowRemove: source.onRowRemove,
  tableOf: (fieldname) =>
    doctypesMeta[props.doctype]?.fields?.find((f) => f.fieldname === fieldname),
})
// a Link opens its record only from a saved record's form: leaving a dialog would drop its edits
if (!source.record) provide(RecordLinkKey, null)
const { users } = usersStore()

const layout = computed(() => {
  const overrides = document.fieldPropertyOverrides || {}
  return toFormLayout(props.tabs, {
    doc: document.doc || {},
    doctype: props.doctype,
    preview: props.preview,
    overrides,
    containerOverrides: overrides,
    lockedFields: document.lockedFields,
    fieldHtml: document.fieldHtmlMap,
    enriched: source.enriched?.value,
    childMetas: childMetasOf(layoutFieldsOf(props.tabs), doctypesMeta),
    users: users.data?.crmUsers?.map((user) => user.name) || [],
    record: source.record,
    onButton: source.onButton,
  })
})

// a form off a record page's Details draws with no menu
const Bare = (_, { slots }) => slots.default?.()

const menu = useRecordMenu()
// space in no section: the Details tab's own menu
const detailsMenu = computed(() => getDetailsGroups(menu))

// the layout section a right-click landed in, by the first field it draws
function getSection(target) {
  const fieldname = target
    .closest('.section')
    ?.querySelector('[data-fieldname]')?.dataset.fieldname
  if (!fieldname) return null
  const sections = props.tabs.flatMap((tab) => tab.sections || [])
  return sections.find((section) =>
    (section.columns || []).some((column) =>
      (column.fields || []).some((field) => field?.fieldname === fieldname),
    ),
  )?.name
}

function getSectionMenu(name) {
  return getSectionGroups({
    editItem: editSectionItem(menu, 'Details', name),
    arrangeItem: menu.arrangeItem(),
  })
}

// a page script's `fields.focus` lands on the field here: its tab first, then its cell
const root = ref(null)
let unregister = () => {}
onMounted(() => {
  unregister = registerLanding(document, (fieldname, { cursor } = {}) =>
    landOnField(layout.value, fieldname, {
      root: root.value,
      showTab: (identity) => (tab.value = identity),
      cursor,
    }),
  )
})
onBeforeUnmount(() => unregister())
</script>
