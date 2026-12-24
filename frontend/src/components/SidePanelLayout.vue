<template>
  <!-- relative: a field's sr-only description is placed against this box, inside the
       panel's scroll, and not against the page, which it would then stretch -->
  <div ref="root" class="sections relative flex flex-col">
    <!-- a right-click on a field or a section's title opens its menu -->
    <FieldsContextMenu
      :doctype="doctype"
      :part="part"
      fieldAttribute="panel-field"
      :isOnValue="(target) => Boolean(target.closest('.field-box'))"
      :getSection="
        (target) => target.closest('[data-section]')?.dataset.section
      "
      :getSectionGroups="getSectionMenu"
      :emptyGroups="emptyMenu"
    >
      <template v-for="section in _sections" :key="section.name">
        <SidePanelSection
          v-if="section.visible"
          class="section"
          :data-section="section.name"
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
                @click="openCustomizeDialog(part)"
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
                :data-panel-field="field.fieldname"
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
    </FieldsContextMenu>
  </div>
</template>

<script setup>
import FieldsContextMenu from '@/components/ContextMenu/FieldsContextMenu.vue'
import {
  editSectionItem,
  getSectionGroups,
  groupsOf,
  useRecordMenu,
} from '@/components/ContextMenu/recordMenu'
import PanelFieldRow from '@/components/SidePanel/PanelFieldRow.vue'
import { OPEN_CUSTOMIZE_DIALOG } from '@/components/CustomizeDialog/keys'
import EditIcon from '@/components/Icons/EditIcon.vue'
import { shownField } from '@/fieldKit/shownField'
import { useDetailsTab } from '@/components/SidePanel/useDetailsTab'
import { provideFieldKit } from '@/fieldKit/adapter'
import { childMetasOf, toFieldNode } from '@/fieldKit/fieldNode'
import { getMeta } from '@/stores/meta'
import { useLinkTitles } from '@/data/linkTitles'
import { usersStore } from '@/stores/users'
import { isMobileView } from '@/composables/settings'
import { SidePanelSection } from '@framework/ui'
import { useDocument } from '@/data/document'
import { isSectionShown } from '@/utils/fieldTransforms'
import { registerLanding } from '@/fieldKit/landing'
import {
  reactive,
  computed,
  watch,
  getCurrentInstance,
  inject,
  nextTick,
  onBeforeUnmount,
  onMounted,
  useTemplateRef,
} from 'vue'

const props = defineProps({
  sections: { type: Object, default: () => ({}) },
  doctype: { type: String, default: 'CRM Lead' },
  docname: { type: String, required: true },
  preview: { type: Boolean, default: false },
  /** The page's Details tab in its hash: a heavy field (Table, Code…) opens there. */
  detailsTab: { type: String, default: '' },
  /** Whether the first field section has the Edit Fields Layout pencil; a panel in parts gives it to one part. */
  editButton: { type: Boolean, default: true },
  /** The Customize dialog's part its sections are: `Side Panel`, or the Inbox's `Inbox Panel`. */
  part: { type: String, default: 'Side Panel' },
})

const emit = defineEmits(['beforeFieldChange', 'afterFieldChange', 'reload'])

const { doctypesMeta } = getMeta(props.doctype)
const { users, isManager } = usersStore()

// the record page's Customize dialog; elsewhere the panel has no pencil
const openCustomizeDialog = inject(OPEN_CUSTOMIZE_DIALOG, null)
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
  fieldsOf: () => doctypesMeta[props.doctype]?.fields,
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
  const field = shownField(layoutField, {
    doc: doc.value,
    overrides: document.fieldPropertyOverrides,
    lockedFields: document.lockedFields,
    preview: props.preview,
  })
  if (field.fieldtype === 'Table' && !details.opens(field.fieldname))
    field.read_only = true
  field.node = toFieldNode(field, {
    doc: doc.value,
    doctype: props.doctype,
    childMetas: childMetasOf([field], doctypesMeta),
    users: users.data?.crmUsers?.map((user) => user.name) || [],
    record: record.value,
  })
  const html = document.fieldHtmlMap?.[field.fieldname]
  if (field.fieldtype === 'HTML' && html !== undefined)
    field.node.ui = { props: { html } }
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
    !openCustomizeDialog ||
    !isManager() ||
    isContactSection ||
    Boolean(section.component) ||
    editButtonAdded ||
    !props.editButton
  )

  // Script hidden override for sections
  if (overrides?.hidden !== undefined) {
    section.visible = !overrides.hidden
  } else if (!props.preview && !isSectionShown(section, doc.value)) {
    section.visible = false
  } else {
    section.visible =
      isContactSection ||
      // a script's panel section draws its own component
      Boolean(section.component) ||
      fields.filter((f) => f.visible).length
  }

  return section
}

const menu = useRecordMenu()
const emptyMenu = computed(() =>
  props.preview ? [] : groupsOf([menu.arrangeItem()]),
)

// a section's title: fold it, edit its fields (a field section), Arrange page
function getSectionMenu(name) {
  const section = _sections.value.find((s) => s.name === name)
  if (!section || props.preview) return []
  const isOpen = openSections[name] ?? section.opened ?? true
  return getSectionGroups({
    isOpen,
    toggle: section.label ? () => (openSections[name] = !isOpen) : null,
    editItem: section.component
      ? null
      : editSectionItem(menu, props.part, name),
    arrangeItem: menu.arrangeItem(),
  })
}

// the record page's field finder lands on a field here: its section opens first
const root = useTemplateRef('root')
let unregisterLanding = () => {}
onMounted(() => {
  if (props.docname && !props.preview)
    unregisterLanding = registerLanding(document, landOnField, 'panel')
})
onBeforeUnmount(() => unregisterLanding())

// a row's control: an editor, an input, or the value a click edits
const FOCUSABLE =
  '[contenteditable="true"], input, textarea, select, [tabindex="0"], button'

async function landOnField(fieldname, { cursor = true } = {}) {
  const section = _sections.value.find(
    (each) =>
      each.visible &&
      (each.columns?.[0]?.fields || []).some(
        (field) => field.visible && field.fieldname === fieldname,
      ),
  )
  if (!section) return false
  const wasOpen = openSections[section.name] ?? section.opened ?? true
  openSections[section.name] = true
  await nextTick()
  if (!wasOpen) await opened(section.name)
  const row = root.value?.querySelector(
    `[data-panel-field="${CSS.escape(fieldname)}"]`,
  )
  if (!row) return false
  row.scrollIntoView({ block: 'center' })
  if (cursor) row.querySelector(FOCUSABLE)?.focus()
  return true
}

// an opening section slides open; a scroll before it ends falls short of the row
function opened(name) {
  const content = root.value?.querySelector(
    `[data-section="${CSS.escape(name)}"] > [data-slot="content"]`,
  )
  return new Promise((resolve) => {
    content?.addEventListener('transitionend', resolve, { once: true })
    // reduced motion, or a hidden tab, sends no transitionend
    setTimeout(resolve, 400)
  })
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
