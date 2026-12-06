<template>
  <div class="sections flex flex-col overflow-y-auto">
    <template v-for="section in _sections" :key="section.name">
      <SidePanelSection
        v-if="section.visible"
        class="section"
        :label="section.label ? __(section.label) : ''"
        :open="openSections[section.name] ?? section.opened ?? true"
        @update:open="(open) => (openSections[section.name] = open)"
      >
        <template v-if="!preview" #actions>
          <slot name="actions" v-bind="{ section }">
            <Button
              v-if="section.showEditButton"
              :tooltip="__('Edit Fields Layout')"
              variant="ghost"
              :icon="EditIcon"
              @click="showSidePanelModal = true"
            />
          </slot>
        </template>
        <slot v-bind="{ section }">
          <template
            v-for="field in section.columns?.[0].fields || []"
            :key="field.fieldname"
          >
            <PanelFieldRow
              v-if="field.visible"
              :field="field"
              :node="field.node"
              :record="record"
              :summaryOpensDetails="details.opens"
              @expand="details.open"
              @button="handleButtonClick"
            />
          </template>
        </slot>
      </SidePanelSection>
    </template>
  </div>
  <SidePanelModal
    v-if="showSidePanelModal"
    v-model="showSidePanelModal"
    :doctype="doctype"
    @reload="() => emit('reload')"
  />
</template>

<script setup>
import PanelFieldRow from '@/components/SidePanel/PanelFieldRow.vue'
import SidePanelModal from '@/components/Modals/SidePanelModal.vue'
import EditIcon from '@/components/Icons/EditIcon.vue'
import { panelField } from '@/components/SidePanel/panelFields'
import { useDetailsTab } from '@/components/SidePanel/useDetailsTab'
import { provideFieldKit } from '@/fieldKit/adapter'
import { childMetasOf, toFieldNode } from '@/fieldKit/fieldNode'
import { getMeta } from '@/stores/meta'
import { useLinkTitles } from '@/data/linkTitles'
import { applyContactOrganizationGrouping } from '@/utils/fieldTransforms'
import { usersStore } from '@/stores/users'
import { isMobileView } from '@/composables/settings'
import { SidePanelSection } from '@framework/ui'
import { useDocument } from '@/data/document'
import { ref, reactive, computed, watch, getCurrentInstance } from 'vue'

const props = defineProps({
  sections: { type: Object, default: () => ({}) },
  doctype: { type: String, default: 'CRM Lead' },
  docname: { type: String, required: true },
  preview: { type: Boolean, default: false },
  addContact: { type: Function, default: null },
  /** The page's Details tab in its hash: a heavy field (Table, Code…) opens there. */
  detailsTab: { type: String, default: '' },
})

const emit = defineEmits(['beforeFieldChange', 'afterFieldChange', 'reload'])

const { doctypesMeta } = getMeta(props.doctype)
const { users, isManager } = usersStore()

const showSidePanelModal = ref(false)
const openSections = reactive({})

let document = reactive({ doc: {}, fieldPropertyOverrides: {} })
let triggerOnChange = async () => {}
let triggerButton = () => {}

if (props.docname) {
  let d = useDocument(props.doctype, props.docname)
  document = d.document
  triggerOnChange = d.triggerOnChange
  triggerButton = d.triggerButton
}

const linkTitles = props.docname
  ? useLinkTitles(props.doctype, props.docname)
  : { data: {}, reload: () => {} }

const { doc } = provideFieldKit({
  document,
  titles: () => linkTitles.data,
  onChange: (fieldname, value, row) =>
    props.preview ? undefined : triggerOnChange(fieldname, value, row),
  afterCommit: save,
})

const details = useDetailsTab(props.doctype, props.detailsTab)

const record = computed(() =>
  props.docname ? { doctype: props.doctype, name: props.docname } : undefined,
)

const linkFieldnames = computed(() =>
  (props.sections || []).flatMap((section) =>
    (section.columns?.[0]?.fields || [])
      .filter((field) => ['Link', 'Dynamic Link'].includes(field.fieldtype))
      .map((field) => field.fieldname),
  ),
)

// A Link value changed by a save, a script or a realtime update needs its title.
watch(
  () => [
    doc.value.name,
    linkFieldnames.value.map((fieldname) => doc.value[fieldname]).join('\n'),
  ],
  ([name, values], [nameBefore, valuesBefore]) => {
    // the first load is the resource's own fetch
    if (name && name === nameBefore && values !== valuesBefore)
      linkTitles.reload()
  },
)

const _sections = computed(() => {
  if (!props.sections?.length) return []
  let editButtonAdded = false
  return props.sections.map((section) => {
    const fields = (section.columns?.[0]?.fields || []).map(parsedField)
    let _section = parsedSection(section, fields, editButtonAdded)
    if (_section.showEditButton) {
      editButtonAdded = true
    }
    return _section
  })
})

// A field the panel draws, with the kit's node for it. A script's HTML shows as it is.
// A Table edits in Details: the panel does not save rows, so where Details does not draw it, it reads.
function parsedField(layoutField) {
  const field = panelField(layoutField, {
    doc: doc.value,
    overrides: document.fieldPropertyOverrides,
    lockedFields: document.lockedFields,
    preview: props.preview,
  })
  if (field.fieldtype === 'Table' && !details.opens(field.fieldname))
    field.read_only = true
  field.node = toFieldNode(field, {
    doc: doc.value,
    childMetas: childMetasOf([field], doctypesMeta),
    users: users.data?.crmUsers?.map((user) => user.name) || [],
    record: record.value,
  })
  const html = document.fieldHtmlMap?.[field.fieldname]
  if (field.fieldtype === 'HTML' && html !== undefined)
    field.node.ui = { props: { html } }
  // a Deal's contact lists the organization's contacts first
  const { grouping } = applyContactOrganizationGrouping(
    field,
    doc.value,
    props.doctype,
  )
  if (grouping) {
    field.grouping = grouping
    field.node.ui = { props: { grouping } }
  }
  return field
}

const instance = getCurrentInstance()
const attrs = instance?.vnode?.props ?? {}

// The side panel saves each change at once, unless the page saves it itself.
function save(fieldname, value) {
  if (props.preview) return
  if (attrs['onBeforeFieldChange'] !== undefined) {
    emit('beforeFieldChange', { [fieldname]: value })
    return
  }
  document.save.submit(null, {
    onSuccess: () => emit('afterFieldChange', { [fieldname]: value }),
  })
}

function parsedSection(section, fields, editButtonAdded) {
  // Merge script property overrides for section
  const overrides = document.fieldPropertyOverrides?.[section.name]
  section = { ...section, ...overrides }
  if (section.columns?.length) {
    section.columns = [
      { ...section.columns[0], fields },
      ...section.columns.slice(1),
    ]
  }

  let isContactSection = section.name == 'contacts_section'
  // a section with a component draws its own header, so it has no place for the pencil
  section.showEditButton = !(
    isMobileView.value ||
    !isManager() ||
    isContactSection ||
    Boolean(section.component) ||
    editButtonAdded
  )

  // Script hidden override for sections
  if (overrides?.hidden !== undefined) {
    section.visible = !overrides.hidden
  } else {
    section.visible =
      isContactSection ||
      // a script's panel section draws its own component
      Boolean(section.component) ||
      fields.filter((f) => f.visible).length
  }

  return section
}

async function handleButtonClick(field) {
  if (props.preview) return

  if (typeof field.click === 'function') {
    await field.click(doc.value)
  } else {
    await triggerButton(field.fieldname)
  }
}
</script>
