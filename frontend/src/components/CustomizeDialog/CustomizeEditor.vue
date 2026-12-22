<!-- The Customize editor of one part (parts.js), as the Customize dialog and the DocType page draw it: the part edited as it is drawn, Quick entry inside its Create dialog's frame, and a right panel that is always there: Fields to add at rest, the selected field's, section's (an Inbox Panel built-in block's: BlockProperties), column's or tab's properties otherwise. A right-click opens what it is on's menu. Its owner holds the editor (useLayoutEditor), the part switcher and Save; its `canvas-top` slot draws over the part (a notice) and `panel-top` over Fields to add. -->
<template>
  <div class="flex min-h-0 flex-1">
    <ContextMenu :options="contextOptions">
      <div
        class="min-w-0 flex-1 select-none overflow-y-auto"
        @click="editor.select.none()"
        @contextmenu="onAreaContext"
      >
        <slot name="canvas-top" />
        <CreateDialogFrame :doctype="doctype" :isShown="isCreateForm">
          <CustomizeSkeleton
            v-if="isLoading"
            :part="part"
            :width
            :class="isCreateForm && IN_FRAME"
          >
            <PartIntro :part="part" />
          </CustomizeSkeleton>
          <FormEditor
            v-else-if="isForm"
            :editor="editor"
            :menus="menus"
            :picker="picker"
            :doctypeLabel="fieldsOwner"
            :width
            :class="isCreateForm && IN_FRAME"
            @context="onContext"
          >
            <PartIntro :part="part" />
          </FormEditor>
          <SidePanelEditor
            v-else
            :editor="editor"
            :menus="menus"
            :picker="picker"
            :doctypeLabel="fieldsOwner"
            :isInboxPanel="part.type === 'Inbox Panel'"
            @context="onContext"
          />
        </CreateDialogFrame>
      </div>
    </ContextMenu>
    <aside
      :aria-label="__('Field panel')"
      class="w-[23rem] shrink-0 overflow-y-auto border-l border-outline-gray-1 pb-6 pl-5 pr-4 pt-1"
    >
      <FieldProperties
        v-if="editor.selectedField.value"
        :key="editor.selectedField.value.fieldname"
        :field="editor.selectedField.value"
        :menu="menus.fieldMenu(editor.selectedField.value.fieldname)"
        :fields="editor.state.fields"
        :canChange="editor.state.canChangeFields"
        :isDesign="editor.isDesign"
        :deleteItem="
          editor.isDesign
            ? getDeleteFieldItem(editor, editor.selectedField.value.fieldname)
            : null
        "
        :focusLabel="Boolean(editor.selection.value?.focusLabel)"
        :isSaveStopped="
          editor.stoppedAt.value === editor.selectedField.value.fieldname
        "
        @back="editor.select.none()"
        @change="(key, value, field) => (field[key] = value)"
        @allProperties="openProperties(editor.selectedField.value.fieldname)"
      />
      <BlockProperties
        v-else-if="editor.selectedSection.value?.block"
        :section="editor.selectedSection.value"
        :menu="menus.sectionMenu(editor.selectedSection.value)"
        @back="editor.select.none()"
        @change="(key, value, section) => (section[key] = value)"
      />
      <SectionProperties
        v-else-if="editor.selectedSection.value"
        :section="editor.selectedSection.value"
        :menu="menus.sectionMenu(editor.selectedSection.value)"
        :fields="editor.state.fields"
        :isForm="isForm"
        @back="editor.select.none()"
        @change="(key, value, section) => (section[key] = value)"
        @columns="
          (count) => editor.setColumnCount(editor.selectedSection.value, count)
        "
        @remove="editor.removeSection(editor.selectedSection.value)"
      />
      <TabProperties
        v-else-if="editor.tabs.selectedTab.value"
        :tab="editor.tabs.selectedTab.value"
        :menu="tabMenus.tabMenu(editor.tabs.selectedTab.value)"
        :isOnly="editor.state.tabs.length < 2"
        @back="editor.select.none()"
        @change="(key, value, tab) => (tab[key] = value)"
        @remove="tabMenus.removeTab(editor.tabs.selectedTab.value)"
      />
      <ColumnProperties
        v-else-if="editor.selectedColumn.value"
        :section="editor.selectedColumn.value.section"
        :index="editor.selectedColumn.value.index"
        :menu="
          menus.columnMenu(
            editor.selectedColumn.value.section,
            editor.selectedColumn.value.index,
          )
        "
        @back="editor.select.none()"
        @remove="
          editor.removeColumn(
            editor.selectedColumn.value.section,
            editor.selectedColumn.value.index,
          )
        "
      />
      <template v-else>
        <slot name="panel-top" />
        <FieldsToAdd
          ref="fieldsToAdd"
          :editor="editor"
          :doctypeLabel="fieldsOwner"
          :partLabel="part.title"
          :rowMenu="menus.addRowMenu"
          :loading="isLoading"
        />
      </template>
    </aside>
    <PropertiesDialog
      v-if="propertiesField"
      :key="propertiesField.fieldname"
      v-model="isPropertiesOpen"
      :field="propertiesField"
      :fields="editor.state.fields"
      :canChange="editor.state.canChangeFields"
      :part="editor.fieldPart.value"
      :changes="editor.fieldChanges.value[propertiesField.fieldname]"
      :isDirty="editor.isDirty.value"
      :isSaveStopped="editor.stoppedAt.value === propertiesField.fieldname"
      @change="(key, value, field) => (field[key] = value)"
    />
  </div>
</template>

<script setup>
import { afterMenuCloses } from '@/components/GenericRecord/customize/menuFocus'
import { getDoctypeNoun } from '@/utils/doctypeRoutes'
import { ContextMenu } from 'frappe-ui'
import { computed, nextTick, provide, ref, useTemplateRef, watch } from 'vue'
import BlockProperties from './BlockProperties.vue'
import ColumnProperties from './ColumnProperties.vue'
import CreateDialogFrame from './CreateDialogFrame.vue'
import CustomizeSkeleton from './CustomizeSkeleton.vue'
import { getDeleteFieldItem } from './deleteField'
import { useEditorMenus } from './editorMenus'
import FieldProperties from './FieldProperties.vue'
import FieldsToAdd from './FieldsToAdd.vue'
import FormEditor from './FormEditor.vue'
import { CREATE_ACTIONS } from './keys'
import PartIntro from './PartIntro.vue'
import PropertiesDialog from './PropertiesDialog.vue'
import { isFormPart } from './parts'
import SectionProperties from './SectionProperties.vue'
import SidePanelEditor from './SidePanelEditor.vue'
import { useAddField } from './useAddField'
import { useTabMenus } from './tabMenus'
import TabProperties from './TabProperties.vue'

const props = defineProps({
  doctype: { type: String, required: true },
  /** The part as the switcher shows it (parts.js), with its title. */
  part: { type: Object, required: true },
  /** The part's useLayoutEditor. */
  editor: { type: Object, required: true },
  /** The part's layout is not in yet: a skeleton in its shape. */
  isLoading: { type: Boolean, default: false },
})

// the content width of the row dialog @framework/ui's grid opens: a frappe-ui
// Dialog of size 3xl (48rem) less its 1.5rem body padding on each side
const ROW_DIALOG_WIDTH = '45rem'
// Quick entry draws in a picture of the Create dialog it becomes
const IN_FRAME = '!max-w-none !px-6 !pb-2 !pt-4'

const isForm = computed(() => isFormPart(props.part))
const isCreateForm = computed(() => props.part.type === 'Quick Entry')
const width = computed(() =>
  props.part.type === 'Grid Row' ? ROW_DIALOG_WIDTH : null,
)
/** Whose fields the panel lists: the table's, for a row part. */
const fieldsOwner = computed(() =>
  props.part.type === 'Grid Row'
    ? props.part.label
    : getDoctypeNoun(props.doctype),
)
const picker = computed(() => useAddField(props.editor))
const menus = computed(() =>
  useEditorMenus(props.editor, props.part.title, picker.value, openProperties),
)
const tabMenus = computed(() =>
  useTabMenus(props.editor, {
    partLabel: props.part.title,
    doctypeLabel: fieldsOwner.value,
  }),
)
const createActions = computed(() => menus.value.createActions(startNewField))
provide(CREATE_ACTIONS, createActions)
// All properties of one field, over the page; it stays mounted while it closes
const propertiesFor = ref(null)
const isPropertiesOpen = ref(false)
const propertiesField = computed(
  () => propertiesFor.value && props.editor.state.fields[propertiesFor.value],
)
function openProperties(fieldname) {
  propertiesFor.value = fieldname
  isPropertiesOpen.value = true
}
const fieldsToAdd = useTemplateRef('fieldsToAdd')

// a right-click opens the target's menu and selects it; on empty space: New section, New field
const menuTarget = ref(null)
// the last right-click's target belongs to the part being left
watch(
  () => props.editor,
  () => (menuTarget.value = null),
)
function onContext(event, kind, item) {
  event.customizeTarget = true
  menuTarget.value = { kind, item }
  const { select, tabs } = props.editor
  if (kind === 'field') select.field(item)
  else if (kind === 'tab') tabs.select(item)
  else if (kind === 'column') select.column(item.section, item.index)
  else select.section(item)
}
function onAreaContext(event) {
  if (!event.customizeTarget) menuTarget.value = null
}
const contextOptions = computed(() => {
  const target = menuTarget.value
  const m = menus.value
  if (target?.kind === 'field') return m.fieldMenu(target.item)
  if (target?.kind === 'section') return m.sectionMenu(target.item)
  if (target?.kind === 'tab') return tabMenus.value.tabMenu(target.item)
  if (target?.kind === 'column')
    return m.columnMenu(target.item.section, target.item.index)
  return createActions.value.map((action) => ({
    ...action,
    onClick: () => afterMenuCloses(action.onClick),
  }))
})
// New field from a menu: the panel at rest, its field types in view
async function startNewField() {
  props.editor.select.none()
  await nextTick()
  fieldsToAdd.value?.showTypes()
}
</script>
