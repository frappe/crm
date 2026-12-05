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
            <div
              v-if="field.visible && FULL_WIDTH.includes(field.fieldtype)"
              class="field"
            >
              <ButtonControl
                v-if="field.fieldtype === 'Button'"
                :label="field.label"
                :icon="field.icon"
                :theme="getButtonTheme(field.button_color)"
                :variant="getButtonVariant(field.button_color)"
                :disabled="Boolean(field.read_only)"
                @click="handleButtonClick(field)"
              />
              <HtmlControl
                v-else
                :html="
                  document.fieldHtmlMap?.[field.fieldname] !== undefined
                    ? document.fieldHtmlMap[field.fieldname]
                    : interpolateTemplate(field.options || '', doc)
                "
              />
            </div>
            <SidePanelField
              v-else-if="field.visible"
              class="field"
              :data-fieldname="field.fieldname"
              :label="__(field.label)"
              :required="
                Boolean(
                  field.reqd ||
                    (field.mandatory_depends_on &&
                      field.mandatory_via_depends_on),
                )
              "
              :read-only="Boolean(field.read_only)"
              v-bind="getOpenProps(field)"
              @open="openField(field)"
            >
              <div class="grid min-h-7 items-center overflow-hidden text-base">
                <div
                  v-if="
                    field.read_only &&
                    !CONTROL_WHEN_READ_ONLY.includes(field.fieldtype)
                  "
                  class="px-2 text-ink-gray-8"
                  :class="
                    isTextareaField(field)
                      ? 'line-clamp-6 whitespace-pre-wrap break-words py-1 leading-5'
                      : 'truncate leading-7'
                  "
                >
                  <Tooltip :text="__(field.tooltip)">
                    <span>{{ readOnlyText(field) }}</span>
                  </Tooltip>
                </div>
                <PrimaryDropdown
                  v-else-if="field.fieldtype === 'Dropdown'"
                  :value="doc[field.fieldname]"
                  :placeholder="field.placeholder"
                  :itemPlaceholder="field.itemPlaceholder"
                  :options="field.options"
                  :validate="field.validate"
                  :onCreate="field.onCreate"
                  :label="field.label"
                />
                <Checkbox
                  v-else-if="field.fieldtype == 'Check'"
                  class="checkbox-control"
                  :modelValue="Boolean(doc[field.fieldname])"
                  :disabled="Boolean(field.read_only)"
                  @update:modelValue="(v) => checkChange(v, field)"
                />
                <PanelTextarea
                  v-else-if="isTextareaField(field)"
                  :modelValue="doc[field.fieldname]"
                  :placeholder="field.placeholder"
                  @change="(v) => fieldChange(v, field)"
                />
                <Select
                  v-else-if="field.fieldtype === 'Select'"
                  class="form-control select-control cursor-pointer truncate"
                  variant="ghost"
                  :modelValue="doc[field.fieldname]"
                  :options="field.options"
                  :placeholder="field.placeholder"
                  @update:modelValue="(v) => fieldChange(v, field)"
                />
                <Link
                  v-else-if="field.fieldtype === 'User'"
                  class="form-control"
                  :value="
                    doc[field.fieldname] &&
                    getUser(doc[field.fieldname]).full_name
                  "
                  doctype="User"
                  :filters="field.filters"
                  :placeholder="field.placeholder"
                  :hideMe="true"
                  @change="(v) => fieldChange(v, field)"
                >
                  <template v-if="doc[field.fieldname]" #prefix>
                    <UserAvatar
                      class="mr-1.5"
                      :user="doc[field.fieldname]"
                      size="sm"
                    />
                  </template>
                  <template #item-prefix="{ option }">
                    <UserAvatar class="mr-1.5" :user="option.value" size="sm" />
                  </template>
                  <template #item-label="{ option }">
                    <Tooltip
                      :text="getUser(option.value).email || option.value"
                    >
                      <div class="cursor-pointer text-ink-gray-9">
                        {{ getUser(option.value).full_name }}
                      </div>
                    </Tooltip>
                  </template>
                </Link>
                <Link
                  v-else-if="['Link', 'Dynamic Link'].includes(field.fieldtype)"
                  class="form-control select-text"
                  :value="displayValue(field)"
                  :doctype="
                    field.fieldtype == 'Link'
                      ? field.options
                      : doc[field.options]
                  "
                  :filters="field.filters"
                  :grouping="field.grouping"
                  :placeholder="field.placeholder"
                  :onCreate="field.create"
                  @change="(v) => fieldChange(v, field)"
                />
                <div
                  v-else-if="field.fieldtype === 'Time'"
                  class="form-control"
                >
                  <TimePicker
                    :model-value="doc[field.fieldname]"
                    :format="getFormat('', '', false, true, false)"
                    :placeholder="field.placeholder"
                    @change="(v) => fieldChange(v, field)"
                  />
                </div>
                <div
                  v-else-if="field.fieldtype === 'Datetime'"
                  class="form-control"
                >
                  <DateTimePicker
                    :model-value="doc[field.fieldname]"
                    :format="getFormat('', '', true, true, false)"
                    :placeholder="field.placeholder"
                    side="left"
                    align="start"
                    @change="(v) => fieldChange(v, field)"
                  />
                </div>
                <div
                  v-else-if="field.fieldtype === 'Date'"
                  class="form-control"
                >
                  <DatePicker
                    :model-value="doc[field.fieldname]"
                    :format="getFormat('', '', true, false, false)"
                    :placeholder="field.placeholder"
                    side="left"
                    align="start"
                    @change="(v) => fieldChange(v, field)"
                  />
                </div>
                <FormattedInput
                  v-else-if="field.fieldtype === 'Percent'"
                  class="form-control"
                  type="text"
                  variant="ghost"
                  :value="getFormattedPercent(field.fieldname, doc)"
                  :placeholder="field.placeholder"
                  :debounce="500"
                  :disabled="Boolean(field.read_only)"
                  @change.stop="fieldChange(flt($event.target.value), field)"
                />
                <Password
                  v-else-if="field.fieldtype === 'Password'"
                  class="form-control"
                  variant="ghost"
                  :modelValue="doc[field.fieldname]"
                  :placeholder="field.placeholder"
                  :disabled="Boolean(field.read_only)"
                  @change.stop="fieldChange($event.target.value, field)"
                />
                <FormattedInput
                  v-else-if="field.fieldtype === 'Int'"
                  class="form-control"
                  type="text"
                  variant="ghost"
                  :value="doc[field.fieldname] || '0'"
                  :placeholder="field.placeholder"
                  :debounce="500"
                  :disabled="Boolean(field.read_only)"
                  @change.stop="fieldChange($event.target.value, field)"
                />
                <FormattedInput
                  v-else-if="field.fieldtype === 'Float'"
                  class="form-control"
                  type="text"
                  variant="ghost"
                  :value="getFormattedFloat(field.fieldname, doc)"
                  :placeholder="field.placeholder"
                  :debounce="500"
                  :disabled="Boolean(field.read_only)"
                  @change.stop="fieldChange(flt($event.target.value), field)"
                />
                <FormattedInput
                  v-else-if="field.fieldtype === 'Currency'"
                  class="form-control"
                  type="text"
                  variant="ghost"
                  :value="getFormattedCurrency(field.fieldname, doc)"
                  :placeholder="field.placeholder"
                  :debounce="500"
                  :disabled="Boolean(field.read_only)"
                  @change.stop="fieldChange(flt($event.target.value), field)"
                />
                <Duration
                  v-else-if="field.fieldtype === 'Duration'"
                  class="form-control"
                  variant="ghost"
                  :modelValue="doc[field.fieldname]"
                  :placeholder="field.placeholder"
                  :disabled="Boolean(field.read_only)"
                  @update:modelValue="(v) => fieldChange(v, field)"
                />
                <!-- Frappe stores Rating as a 0-1 fraction; Rating works in star units -->
                <Rating
                  v-else-if="field.fieldtype === 'Rating'"
                  class="px-2"
                  size="sm"
                  :step="0.5"
                  :modelValue="(doc[field.fieldname] || 0) * ratingMax(field)"
                  :max="ratingMax(field)"
                  :disabled="Boolean(field.read_only)"
                  @update:modelValue="
                    (v) => fieldChange(v / ratingMax(field), field)
                  "
                />
                <AttachControl
                  v-else-if="
                    ['Attach', 'Attach Image'].includes(field.fieldtype)
                  "
                  class="attach-control"
                  :value="doc[field.fieldname]"
                  :doctype="doctype"
                  :docname="doc.name"
                  :fieldname="field.fieldname"
                  :imageOnly="field.fieldtype === 'Attach Image'"
                  :disabled="Boolean(field.read_only)"
                  @change="(v) => fieldChange(v, field)"
                />
                <GeolocationControl
                  v-else-if="field.fieldtype === 'Geolocation'"
                  class="geolocation-control"
                  :value="doc[field.fieldname]"
                  :disabled="Boolean(field.read_only)"
                  @change="(v) => fieldChange(v, field)"
                />
                <TextEditorControl
                  v-else-if="field.fieldtype === 'Text Editor'"
                  variant="ghost"
                  :fixed-menu="false"
                  :bubble-menu="true"
                  :editorClass="
                    [
                      'w-full !min-h-7 !h-auto !px-2 !py-1',
                      field.read_only ? '!opacity-100' : '',
                    ].join(' ')
                  "
                  :value="doc[field.fieldname]"
                  :placeholder="field.placeholder"
                  :disabled="Boolean(field.read_only)"
                  @change="(v) => fieldChange(v, field)"
                />
                <TableMultiselectInput
                  v-else-if="field.fieldtype === 'Table MultiSelect'"
                  variant="ghost"
                  :modelValue="doc[field.fieldname] || []"
                  :doctype="field.options"
                  :placeholder="field.placeholder"
                  @change="(v) => fieldChange(v, field)"
                />
                <TextInput
                  v-else
                  class="form-control"
                  type="text"
                  variant="ghost"
                  :modelValue="doc[field.fieldname]"
                  :placeholder="field.placeholder"
                  @change.stop="fieldChange($event.target.value, field)"
                />
              </div>
              <template
                v-if="
                  field.fieldtype === 'Link' &&
                  field.edit &&
                  doc[field.fieldname]
                "
                #actions
              >
                <button
                  type="button"
                  class="opacity-0 focus-visible:opacity-100 group-focus-within/field:opacity-100 group-hover/field:opacity-100 [@media(hover:none)]:opacity-100"
                  :aria-label="__('Edit {0}', [__(field.label)])"
                  @click.stop="field.edit(doc[field.fieldname])"
                >
                  <EditIcon
                    class="size-3.5 text-ink-gray-5 hover:text-ink-gray-8"
                  />
                </button>
              </template>
            </SidePanelField>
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
import FormattedInput from '@/components/Controls/FormattedInput.vue'
import AttachControl from '@/components/Controls/AttachControl.vue'
import HtmlControl from '@/components/Controls/HtmlControl.vue'
import GeolocationControl from '@/components/Controls/GeolocationControl.vue'
import TextEditorControl from '@/components/Controls/TextEditorControl.vue'
import ButtonControl, {
  getButtonTheme,
  getButtonVariant,
} from '@/components/Controls/ButtonControl.vue'
import PrimaryDropdown from '@/components/PrimaryDropdown.vue'
import PanelTextarea from '@/components/Controls/PanelTextarea.vue'
import TableMultiselectInput from '@/components/Controls/TableMultiselectInput.vue'
import EditIcon from '@/components/Icons/EditIcon.vue'
import Link from '@/components/Controls/Link.vue'
import UserAvatar from '@/components/UserAvatar.vue'
import SidePanelModal from '@/components/Modals/SidePanelModal.vue'
import { getMeta } from '@/stores/meta'
import { getLinkTitle, useLinkTitles } from '@/data/linkTitles'
import { getLinkedRecordRoute } from '@/utils/doctypeRoutes'
import {
  parseLinkFilters,
  applyContactOrganizationGrouping,
} from '@/utils/fieldTransforms'
import { usersStore } from '@/stores/users'
import { isMobileView } from '@/composables/settings'
import { createDocument } from '@/composables/document'
import {
  getFormat,
  evaluateDependsOnValue,
  isNull,
  interpolateTemplate,
} from '@/utils'
import { flt } from '@/utils/numberFormat.js'
import {
  Checkbox,
  DatePicker,
  DateTimePicker,
  Duration,
  Password,
  Rating,
  Select,
  TextInput,
  TimePicker,
  Tooltip,
} from 'frappe-ui'
import { SidePanelField, SidePanelSection } from '@framework/ui'
import { useDocument } from '@/data/document'
import { ref, reactive, computed, watch, getCurrentInstance } from 'vue'
import { useRouter } from 'vue-router'

const props = defineProps({
  sections: { type: Object, default: () => ({}) },
  doctype: { type: String, default: 'CRM Lead' },
  docname: { type: String, required: true },
  preview: { type: Boolean, default: false },
  addContact: { type: Function, default: null },
})

const emit = defineEmits(['beforeFieldChange', 'afterFieldChange', 'reload'])

const { getFormattedPercent, getFormattedFloat, getFormattedCurrency } =
  getMeta(props.doctype)

const { users, isManager, getUser } = usersStore()

const router = useRouter()

const showSidePanelModal = ref(false)
const openSections = reactive({})

const FULL_WIDTH = ['Button', 'HTML']
// These keep their control when read-only; any other read-only field shows its value as text.
const CONTROL_WHEN_READ_ONLY = [
  'Check',
  'Dropdown',
  'Duration',
  'Rating',
  'Attach',
  'Attach Image',
  'Geolocation',
  'Text Editor',
]

let document = { doc: {} }
let triggerOnChange
let triggerButton = () => {}

if (props.docname) {
  let d = useDocument(props.doctype, props.docname)
  document = d.document
  triggerOnChange = d.triggerOnChange
  triggerButton = d.triggerButton
}

const doc = computed(() => document.doc || {})

const linkFieldnames = computed(() =>
  (props.sections || []).flatMap((section) =>
    (section.columns?.[0]?.fields || [])
      .filter((field) => ['Link', 'Dynamic Link'].includes(field.fieldtype))
      .map((field) => field.fieldname),
  ),
)

const linkTitles = props.docname
  ? useLinkTitles(props.doctype, props.docname)
  : { data: {}, reload: () => {} }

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

/** The text a field shows: a Link's record title, else the stored value. */
function displayValue(field) {
  if (!['Link', 'Dynamic Link'].includes(field.fieldtype))
    return doc.value[field.fieldname]
  return getLinkTitle(linkTitles.data, field, doc.value)
}

// How a read-only value reads: as its editable control shows it.
const READ_ONLY_FORMATS = {
  Currency: (field) => getFormattedCurrency(field.fieldname, doc.value),
  Float: (field) => getFormattedFloat(field.fieldname, doc.value),
  Percent: (field) => getFormattedPercent(field.fieldname, doc.value),
  Date: (field) => getFormat(doc.value[field.fieldname], '', true),
  Datetime: (field) => getFormat(doc.value[field.fieldname], '', true, true),
}

function readOnlyText(field) {
  const value = doc.value[field.fieldname]
  if (value == null || value === '') return ''
  return READ_ONLY_FORMATS[field.fieldtype]?.(field) ?? displayValue(field)
}

const _sections = computed(() => {
  if (!props.sections?.length) return []
  let editButtonAdded = false
  return props.sections.map((section) => {
    if (section.columns?.length) {
      section.columns[0].fields = section.columns[0].fields.map((field) => {
        return parsedField(field)
      })
    }
    let _section = parsedSection(section, editButtonAdded)
    if (_section.showEditButton) {
      editButtonAdded = true
    }
    return _section
  })
})

function parsedField(field) {
  // Clone to avoid mutating the cached layout data
  field = { ...field }

  // Merge script property overrides
  const overrides = document.fieldPropertyOverrides?.[field.fieldname]
  if (overrides) {
    Object.assign(field, overrides)
  }

  if (field.fieldtype == 'Select' && typeof field.options === 'string') {
    field.options = field.options.split('\n').map((option) => {
      return { label: option, value: option }
    })

    if (field.options[0].value !== '' && !field.reqd) {
      field.options.unshift({ label: '', value: '' })
    }
  }

  if (field.fieldtype === 'Link' && field.options === 'User') {
    field.fieldtype = 'User'
    field.link_filters = JSON.stringify({
      name: ['in', users.data?.crmUsers?.map((user) => user.name)],
      ignore_user_type: 1,
      ...(parseLinkFilters(field.link_filters, { doc: doc.value }) || {}),
    })
  }

  if (field.fieldtype === 'Link' && field.options !== 'User') {
    if (!field.create) {
      field.create = (value, close) => {
        const callback = (d) => {
          if (d) fieldChange(d.name, field)
        }
        createDocument(field.options, value, close, callback)
      }
    }
  }

  field = applyContactOrganizationGrouping(field, doc.value, props.doctype)

  const read_only_via_depends_on = evaluateDependsOnValue(
    field.read_only_depends_on,
    doc.value,
  )

  // Script overrides for read_only take priority over depends_on; a record
  // the page locked (see useRecordLocks) wins over both
  const scriptReadOnly = overrides?.read_only
  const effectiveReadOnly =
    Boolean(document.lockedFields?.has(field.fieldname)) ||
    (scriptReadOnly !== undefined
      ? scriptReadOnly
      : field.read_only ||
        (field.read_only_depends_on && read_only_via_depends_on))

  let _field = {
    ...field,
    filters: parseLinkFilters(field.link_filters, { doc: doc.value }),
    placeholder: field.placeholder || __('Add {0}...', [__(field.label)]),
    display_via_depends_on: evaluateDependsOnValue(field.depends_on, doc.value),
    mandatory_via_depends_on: evaluateDependsOnValue(
      field.mandatory_depends_on,
      doc.value,
    ),
    read_only: effectiveReadOnly,
  }

  _field.visible = isFieldVisible(_field, overrides?.hidden)
  return _field
}

const instance = getCurrentInstance()
const attrs = instance?.vnode?.props ?? {}

function isExternalUrl(value) {
  return typeof value === 'string' && /^https?:\/\//i.test(value.trim())
}

/** The open arrow's props: a linked record that opens in CRM, or a web address. */
function getOpenProps(field) {
  const value = doc.value[field.fieldname]
  if (!value) return {}
  const route = getLinkedRecordRoute(field, doc.value)
  if (route) {
    const title = getLinkTitle(linkTitles.data, field, doc.value)
    return {
      href: router.resolve(route).href,
      hrefLabel: __('Open {0}', [title]),
    }
  }
  if (isExternalUrl(value)) {
    const href = value.trim()
    return { href, external: true, hrefLabel: __('Open {0}', [href]) }
  }
  return {}
}

/** A plain click on the open arrow: the page's own handler, else the record's CRM page. */
function openField(field) {
  if (field.link) return field.link(doc.value[field.fieldname])
  router.push(getLinkedRecordRoute(field, doc.value))
}

async function fieldChange(value, df) {
  if (props.preview) return

  await triggerOnChange(df.fieldname, value)

  const hasListener = attrs['onBeforeFieldChange'] !== undefined

  if (hasListener) {
    emit('beforeFieldChange', { [df.fieldname]: value })
  } else {
    document.save.submit(null, {
      onSuccess: () => emit('afterFieldChange', { [df.fieldname]: value }),
    })
  }
}

function parsedSection(section, editButtonAdded) {
  // Merge script property overrides for section
  const overrides = document.fieldPropertyOverrides?.[section.name]
  if (overrides) {
    section = { ...section, ...overrides }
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
      section.columns?.[0].fields.filter((f) => f.visible).length
  }

  return section
}

function isFieldVisible(field, scriptHidden) {
  if (props.preview) return true

  // Script override for hidden wins over everything
  if (scriptHidden !== undefined) return !scriptHidden

  let readOnlyField =
    field.read_only || field.fieldtype === 'Read Only' ? true : false

  let hideEmptyReadOnlyField =
    isNull(doc.value[field.fieldname]) &&
    Number(window.sysdefaults?.hide_empty_read_only_fields ?? 1)

  let showReadOnlyField = readOnlyField && !hideEmptyReadOnlyField

  return (
    (field.fieldtype == 'Check' ||
      field.fieldtype == 'Button' ||
      showReadOnlyField ||
      !readOnlyField) &&
    (!field.depends_on || field.display_via_depends_on) &&
    !field.hidden
  )
}

async function handleButtonClick(field) {
  if (props.preview) return

  if (typeof field.click === 'function') {
    await field.click(doc.value)
  } else {
    await triggerButton(field.fieldname)
  }
}

const textareaFieldtypes = ['Small Text', 'Text', 'Long Text', 'Code']
function isTextareaField(field) {
  return textareaFieldtypes.includes(field.fieldtype)
}

function ratingMax(field) {
  return Number(field.options) || 5
}

function checkChange(value, df) {
  const next = value ? 1 : 0
  if (next === (doc.value[df.fieldname] ? 1 : 0)) return
  fieldChange(next, df)
}
</script>

<style scoped>
/* The row's box owns the hover fill and the focus ring, so CRM's ghost controls draw neither. */
:deep(.form-control input),
:deep(.form-control button),
:deep(.attach-control),
:deep(.geolocation-control),
:deep(.dropdown-button) {
  border-color: transparent;
  background: transparent;
  box-shadow: none;
}

:deep(.form-control button) {
  gap: 0;
}

:deep(.form-control button > div) {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

/* A chevron shows only while its row is open. */
.field:not(:focus-within):not(:has([data-state='open'], [aria-expanded='true']))
  :deep(.lucide-chevron-down) {
  visibility: hidden;
}

:deep(.checkbox-control [data-slot='control']) {
  margin-left: 8px;
  cursor: pointer;
}

/* PrimaryDropdown is a borderless button with px-2.5; its text lines up with the inputs at 8px. */
:deep(.dropdown-button) {
  padding-left: 8px !important;
  padding-right: 8px !important;
}
</style>
