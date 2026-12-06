<template>
  <div v-if="field.visible" class="field" :data-fieldname="field.fieldname">
    <div
      v-if="
        field.fieldtype != 'Check' &&
        field.fieldtype != 'Button' &&
        field.fieldtype != 'HTML'
      "
      class="mb-2 flex items-center justify-between gap-2 text-sm text-ink-gray-5"
    >
      <span>
        {{ __(field.label) }}
        <span
          v-if="
            field.reqd ||
            (field.mandatory_depends_on && field.mandatory_via_depends_on)
          "
          class="text-ink-red-4"
          >*</span
        >
      </span>
      <Tooltip v-if="isEnriched" :text="__('Enriched from website')">
        <span
          class="lucide-zap size-3 shrink-0 text-ink-blue-5"
          :aria-label="__('Enriched from website')"
        />
      </Tooltip>
    </div>
    <FormControl
      v-if="
        (field.read_only || field.fieldtype === 'Read Only') &&
        ![
          'Table',
          'Int',
          'Float',
          'Currency',
          'Percent',
          'Check',
          'Duration',
          'Rating',
          'Button',
          'Attach',
          'Attach Image',
          'HTML',
          'Geolocation',
          'Text Editor',
        ].includes(field.fieldtype)
      "
      v-model="data[field.fieldname]"
      type="text"
      :placeholder="getPlaceholder(field)"
      :disabled="true"
      :description="field.description"
    >
      <template v-if="isPhone" #suffix>
        <FieldActionPhone :field="field" :value="data[field.fieldname]" />
      </template>
    </FormControl>
    <GridCardsPhone
      v-else-if="field.fieldtype === 'Table'"
      v-model="data[field.fieldname]"
      :parentDoc="data"
      :doctype="field.options"
      :parentDoctype="doctype"
      :parentFieldname="field.fieldname"
      :readOnly="Boolean(field.read_only)"
    />
    <!-- a script's multi-value field, such as a contact's emails: pick the primary, add, edit, remove -->
    <div
      v-else-if="field.fieldtype === 'Dropdown'"
      class="rounded bg-surface-gray-2"
    >
      <PrimaryDropdown
        :value="data[field.fieldname]"
        :placeholder="getPlaceholder(field)"
        :itemPlaceholder="field.itemPlaceholder"
        :options="field.options"
        :validate="field.validate"
        :onCreate="field.onCreate"
        :label="__(field.label)"
      />
    </div>
    <SheetPicker
      v-else-if="field.fieldtype === 'Select' && usesSheet"
      :modelValue="data[field.fieldname]"
      :options="field.options"
      :placeholder="getPlaceholder(field)"
      :sheetTitle="__(field.label)"
      :required="Boolean(field.reqd)"
      :disabled="Boolean(field.disabled)"
      :description="field.description"
      @update:modelValue="(v) => fieldChange(v, field)"
    />
    <Select
      v-else-if="field.fieldtype === 'Select' && hasOptionIcons"
      v-model="data[field.fieldname]"
      class="w-full"
      :options="field.options"
      :placeholder="getPlaceholder(field)"
      :disabled="Boolean(field.disabled)"
      :description="field.description"
      @update:modelValue="(e) => fieldChange(e, field)"
    />
    <FormControl
      v-else-if="field.fieldtype === 'Select'"
      v-model="data[field.fieldname]"
      type="select"
      class="form-control"
      :class="field.prefix ? 'prefix' : ''"
      :options="field.options"
      :placeholder="getPlaceholder(field)"
      :disabled="Boolean(field.disabled)"
      :description="field.description"
      @update:modelValue="(e) => fieldChange(e, field)"
    >
      <template v-if="field.prefix" #prefix>
        <IndicatorIcon :class="field.prefix" />
      </template>
    </FormControl>
    <div v-else-if="field.fieldtype == 'Check'">
      <div class="flex items-center gap-2">
        <FormControl
          v-model="data[field.fieldname]"
          class="form-control"
          type="checkbox"
          :disabled="Boolean(field.disabled)"
          @change="(e) => fieldChange(e.target.checked, field)"
        />
        <label
          class="text-sm text-ink-gray-5"
          @click="
            () => {
              if (!Boolean(field.disabled)) {
                data[field.fieldname] = !data[field.fieldname]
              }
            }
          "
        >
          {{ __(field.label) }}
          <span v-if="field.mandatory" class="text-ink-red-5">*</span>
        </label>
      </div>
      <p v-if="field.description" class="mt-1.5 text-p-sm text-ink-gray-5">
        {{ __(field.description) }}
      </p>
    </div>
    <div
      v-else-if="['Link', 'Dynamic Link'].includes(field.fieldtype)"
      class="flex gap-1"
    >
      <Link
        class="form-control flex-1 truncate"
        :value="data[field.fieldname]"
        :doctype="
          field.fieldtype == 'Link' ? field.options : data[field.options]
        "
        :filters="field.filters"
        :grouping="field.grouping"
        :placeholder="getPlaceholder(field)"
        :sheetTitle="__(field.label)"
        :disabled="Boolean(field.disabled)"
        :onCreate="field.create"
        @change="(v) => fieldChange(v, field)"
      />
      <Button
        v-if="data[field.fieldname] && field.edit"
        class="shrink-0"
        :label="__('Edit')"
        :iconLeft="EditIcon"
        @click="field.edit(data[field.fieldname])"
      />
      <Button
        v-else-if="linkedRecordRoute"
        class="shrink-0"
        :icon="ArrowUpRightIcon"
        :aria-label="__('Open')"
        :tooltip="__('Open')"
        @click="router.push(linkedRecordRoute)"
      />
    </div>

    <TableMultiselectInput
      v-else-if="field.fieldtype === 'Table MultiSelect'"
      v-model="data[field.fieldname]"
      :doctype="field.options"
      v-bind="usesSheet ? { sheetTitle: __(field.label) } : {}"
      @change="(v) => fieldChange(v, field)"
    />

    <Link
      v-else-if="field.fieldtype === 'User'"
      class="form-control"
      :value="data[field.fieldname] && getUser(data[field.fieldname]).full_name"
      :doctype="field.options"
      :filters="field.filters"
      :placeholder="getPlaceholder(field)"
      :sheetTitle="__(field.label)"
      :hideMe="true"
      @change="(v) => fieldChange(v, field)"
    >
      <template #prefix>
        <UserAvatar
          v-if="data[field.fieldname]"
          class="mr-2"
          :user="data[field.fieldname]"
          size="sm"
        />
      </template>
      <template #item-prefix="{ option }">
        <UserAvatar class="mr-2" :user="option.value" size="sm" />
      </template>
      <template #item-label="{ option }">
        <Tooltip :text="option.value">
          <div class="cursor-pointer text-ink-gray-9">
            {{ getUser(option.value).full_name }}
          </div>
        </Tooltip>
      </template>
    </Link>
    <Combobox
      v-else-if="field.fieldtype === 'Autocomplete'"
      v-model="data[field.fieldname]"
      class="w-full"
      :options="getAutocompleteOptions(field)"
      :placeholder="getPlaceholder(field)"
      :disabled="Boolean(field.disabled)"
      @update:modelValue="(v) => fieldChange(v, field, data)"
    />
    <TimePicker
      v-else-if="field.fieldtype === 'Time'"
      :model-value="data[field.fieldname]"
      :format="getFormat('', '', false, true, false)"
      :placeholder="getPlaceholder(field)"
      :disabled="Boolean(field.disabled)"
      class="border-none"
      @change="(v) => fieldChange(v, field)"
    />
    <DateTimePicker
      v-else-if="field.fieldtype === 'Datetime'"
      :model-value="data[field.fieldname]"
      :format="getFormat('', '', true, true, false)"
      :placeholder="getPlaceholder(field)"
      :disabled="Boolean(field.disabled)"
      class="border-none"
      @change="(v) => fieldChange(v, field)"
    />
    <DatePickerSheet
      v-else-if="field.fieldtype === 'Date' && usesSheet"
      :modelValue="data[field.fieldname] || ''"
      :placeholder="getPlaceholder(field)"
      :sheetTitle="__(field.label)"
      :required="Boolean(field.reqd)"
      :disabled="Boolean(field.disabled)"
      @change="(v) => fieldChange(v, field)"
    />
    <DatePicker
      v-else-if="field.fieldtype === 'Date'"
      :model-value="data[field.fieldname]"
      :format="getFormat('', '', true, false, false)"
      :placeholder="getPlaceholder(field)"
      :disabled="Boolean(field.disabled)"
      class="border-none"
      @change="(v) => fieldChange(v, field)"
    />
    <FormControl
      v-else-if="
        ['Small Text', 'Text', 'Long Text', 'Code'].includes(field.fieldtype)
      "
      type="textarea"
      :value="data[field.fieldname]"
      :placeholder="getPlaceholder(field)"
      :disabled="Boolean(field.disabled)"
      :description="field.description"
      @change="fieldChange($event.target.value, field)"
    />
    <Password
      v-else-if="field.fieldtype === 'Password'"
      :value="data[field.fieldname]"
      :placeholder="getPlaceholder(field)"
      :disabled="Boolean(field.disabled)"
      :description="field.description"
      @change="fieldChange($event.target.value, field)"
    />
    <FormattedInput
      v-else-if="field.fieldtype === 'Int'"
      type="text"
      :placeholder="getPlaceholder(field)"
      :value="data[field.fieldname] || '0'"
      :disabled="Boolean(field.disabled)"
      :description="field.description"
      @change="fieldChange($event.target.value, field)"
    />
    <FormattedInput
      v-else-if="field.fieldtype === 'Percent'"
      type="text"
      :value="getFormattedPercent(field.fieldname, data)"
      :placeholder="getPlaceholder(field)"
      :disabled="Boolean(field.disabled)"
      :description="field.description"
      @change="fieldChange(flt($event.target.value), field)"
    />
    <FormattedInput
      v-else-if="field.fieldtype === 'Float'"
      type="text"
      :value="getFormattedFloat(field.fieldname, data)"
      :placeholder="getPlaceholder(field)"
      :disabled="Boolean(field.disabled)"
      :description="field.description"
      @change="fieldChange(flt($event.target.value), field)"
    />
    <FormattedInput
      v-else-if="field.fieldtype === 'Currency'"
      type="text"
      :value="getFormattedCurrency(field.fieldname, data, parentDoc)"
      :placeholder="getPlaceholder(field)"
      :disabled="Boolean(field.disabled)"
      :description="field.description"
      @change="fieldChange(flt($event.target.value), field)"
    />
    <DurationInput
      v-else-if="field.fieldtype === 'Duration'"
      :value="data[field.fieldname]"
      :placeholder="getPlaceholder(field)"
      :disabled="Boolean(field.disabled)"
      :description="field.description"
      @change="(v) => fieldChange(v, field)"
    />
    <RatingInput
      v-else-if="field.fieldtype === 'Rating'"
      :value="data[field.fieldname]"
      :max="field.options || 5"
      :disabled="Boolean(field.disabled)"
      @change="(v) => fieldChange(v, field)"
    />
    <ButtonControl
      v-else-if="field.fieldtype === 'Button'"
      :label="field.label"
      :icon="field.icon"
      :theme="getButtonTheme(field.button_color)"
      :variant="getButtonVariant(field.button_color)"
      :disabled="Boolean(field.disabled)"
      @click="handleButtonClick(field)"
    />
    <AttachControl
      v-else-if="['Attach', 'Attach Image'].includes(field.fieldtype)"
      :value="data[field.fieldname]"
      :doctype="doctype"
      :docname="data.name"
      :fieldname="field.fieldname"
      :imageOnly="field.fieldtype === 'Attach Image'"
      :disabled="Boolean(field.disabled)"
      @change="(v) => fieldChange(v, field)"
    />
    <HtmlControl v-else-if="field.fieldtype === 'HTML'" :html="resolvedHtml" />
    <TextEditorControl
      v-else-if="field.fieldtype === 'Text Editor'"
      :value="data[field.fieldname]"
      :placeholder="getPlaceholder(field)"
      :mentions="isNote"
      :bubbleMenu="isNote"
      :editorClass="isNote ? '!min-h-[16rem]' : ''"
      :disabled="Boolean(field.disabled)"
      @change="(v) => fieldChange(v, field)"
    />
    <GeolocationControl
      v-else-if="field.fieldtype === 'Geolocation'"
      :value="data[field.fieldname]"
      :disabled="Boolean(field.disabled)"
      @change="(v) => fieldChange(v, field)"
    />
    <FormControl
      v-else-if="field.options === 'Phone'"
      type="text"
      :placeholder="getPlaceholder(field)"
      :value="data[field.fieldname]"
      :disabled="Boolean(field.disabled)"
      :description="field.description"
      :error="
        Boolean(data[field.fieldname]) && !validatePhone(data[field.fieldname])
          ? __('Enter a valid phone number')
          : undefined
      "
      @change="fieldChange($event.target.value, field)"
    >
      <template v-if="isPhone" #suffix>
        <FieldActionPhone :field="field" :value="data[field.fieldname]" />
      </template>
    </FormControl>
    <div v-else class="flex items-center gap-1">
      <FormControl
        class="flex-1"
        type="text"
        :placeholder="getPlaceholder(field)"
        :value="data[field.fieldname]"
        :disabled="Boolean(field.disabled)"
        :description="field.description"
        @change="fieldChange($event.target.value, field)"
      >
        <template v-if="isPhone" #suffix>
          <FieldActionPhone :field="field" :value="data[field.fieldname]" />
        </template>
      </FormControl>
      <ArrowUpRightIcon
        v-if="!isPhone && isExternalUrl(data[field.fieldname])"
        class="h-4 w-4 shrink-0 cursor-pointer text-ink-gray-5 hover:text-ink-gray-8"
        @click.stop="openExternalUrl(data[field.fieldname])"
      />
    </div>
    <p v-if="field.error" class="mt-1.5 text-p-sm text-ink-red-4">
      {{ field.error }}
    </p>
  </div>
</template>
<script setup>
import Password from '@/components/Controls/Password.vue'
import FormattedInput from '@/components/Controls/FormattedInput.vue'
import DurationInput from '@/components/Controls/DurationInput.vue'
import RatingInput from '@/components/Controls/RatingInput.vue'
import AttachControl from '@/components/Controls/AttachControl.vue'
import HtmlControl from '@/components/Controls/HtmlControl.vue'
import TextEditorControl from '@/components/Controls/TextEditorControl.vue'
import GeolocationControl from '@/components/Controls/GeolocationControl.vue'
import ButtonControl, {
  getButtonTheme,
  getButtonVariant,
} from '@/components/Controls/ButtonControl.vue'
import EditIcon from '@/components/Icons/EditIcon.vue'
import ArrowUpRightIcon from '@/components/Icons/ArrowUpRightIcon.vue'
import IndicatorIcon from '@/components/Icons/IndicatorIcon.vue'
import TaskPriorityIcon from '@/components/Icons/TaskPriorityIcon.vue'
import UserAvatar from '@/components/UserAvatar.vue'
import TableMultiselectInput from '@/components/Controls/TableMultiselectInput.vue'
import Link from '@/components/Controls/Link.vue'
import GridCardsPhone from '@/components/Controls/GridCardsPhone.vue'
import PrimaryDropdown from '@/components/PrimaryDropdown.vue'
import SheetPicker from '@/components/Controls/SheetPicker.vue'
import DatePickerSheet from '@/components/Controls/DatePickerSheet.vue'
import FieldActionPhone from '@/components/FieldLayout/FieldActionPhone.vue'
import { isPhone, usePhonePickers } from '@/composables/phone'
import { createDocument } from '@/composables/document'
import {
  getFormat,
  evaluateDependsOnValue,
  isNull,
  interpolateTemplate,
  validatePhone,
} from '@/utils'
import { flt, formatNumber, formatCurrency } from '@/utils/numberFormat.js'
import { getMeta } from '@/stores/meta'
import { getLinkedRecordRoute } from '@/utils/doctypeRoutes'
import {
  parseLinkFilters,
  applyStateFieldOptions,
  applyContactOrganizationGrouping,
} from '@/utils/fieldTransforms'
import { isFetchedFromLink } from '@/utils/fetchFrom'
import { usersStore } from '@/stores/users'
import { useDocument } from '@/data/document'
import { injectEnrichedFieldnames } from '@/data/enrichedFields'

import {
  Combobox,
  Select,
  Tooltip,
  DatePicker,
  DateTimePicker,
  TimePicker,
} from 'frappe-ui'
import { computed, provide, inject, ref, h, unref } from 'vue'
import { useRouter } from 'vue-router'

const props = defineProps({
  field: { type: Object, required: true },
})

const data = inject('data')
const doctype = inject('doctype')
const isNote = computed(() => unref(doctype) === 'FCRM Note')
const docname = inject('docname', null)
const preview = inject('preview')
const isGridRow = inject('isGridRow')
// Select, Date and Table MultiSelect pick from a sheet in a phone's Details (Link does so itself)
const usesSheet = usePhonePickers()
const gridReadOnly = inject('gridReadOnly', null)
// Provided by the Data tab, and empty for any other record, so the icon
// never shows in a modal's fields (Quick Entry, layout preview).
const enrichedFieldnames = injectEnrichedFieldnames(doctype, docname)
const isEnriched = computed(
  () =>
    !preview &&
    !isGridRow &&
    enrichedFieldnames.value.has(props.field.fieldname),
)

// Guard getMeta — skip when doctype is empty (inline/standalone mode)
let getFormattedPercent, getFormattedFloat, getFormattedCurrency
if (doctype) {
  ;({ getFormattedPercent, getFormattedFloat, getFormattedCurrency } =
    getMeta(doctype))
} else {
  getFormattedPercent = (fn, doc) => formatNumber(doc[fn], '', null) + '%'
  getFormattedFloat = (fn, doc) => formatNumber(doc[fn], '', null)
  getFormattedCurrency = (fn, doc) =>
    formatCurrency(doc[fn], '', window.sysdefaults?.currency || 'USD', null)
}

const { users, getUser } = usersStore()
const router = useRouter()

// A saved record's Link value opens on its CRM page; not in a grid row or preview.
const linkedRecordRoute = computed(() =>
  preview || isGridRow || !unref(docname)
    ? null
    : getLinkedRecordRoute(field.value, data.value),
)

let triggerOnChange
let triggerButton
let parentDoc
const formDocument = ref(null)

// Standalone mode: context injected from FieldLayout when context prop is set
const standaloneContext = inject('fieldLayoutContext', null)

if (standaloneContext) {
  // Standalone mode — no useDocument, no scripting triggers
  // Field changes update data directly
  triggerOnChange = async (fieldname, value, row) => {
    if (row) {
      row[fieldname] = value
    } else {
      data.value[fieldname] = value
    }
  }
  triggerButton = async () => {}
  formDocument.value = standaloneContext

  // Provide no-op triggers for child Grid components
  provide('triggerOnChange', triggerOnChange)
  provide('triggerButton', triggerButton)
  provide('triggerOnRowAdd', async () => {})
  provide('triggerOnRowRemove', async () => {})
  provide(
    'fieldPropertyOverrides',
    computed(() => standaloneContext?.fieldPropertyOverrides || {}),
  )
} else if (!isGridRow) {
  // Bind to the document by its authoritative name (injected from FieldLayout),
  // falling back to data.name. Using data.name alone breaks the first edit of a
  // freshly-loaded doc: name is still empty, so changes write to the wrong
  // (new-document) cache slot and the first save serializes the pristine doc.
  const resolvedName = docname != null ? docname.value : data.value.name
  const {
    triggerOnChange: trigger,
    triggerButton: triggerBtn,
    triggerOnRowAdd,
    triggerOnRowRemove,
    document: doc,
  } = useDocument(doctype, resolvedName)
  triggerOnChange = trigger
  triggerButton = triggerBtn
  formDocument.value = doc

  provide('triggerOnChange', triggerOnChange)
  provide('triggerButton', triggerButton)
  provide('triggerOnRowAdd', triggerOnRowAdd)
  provide('triggerOnRowRemove', triggerOnRowRemove)
  provide(
    'fieldPropertyOverrides',
    computed(() => formDocument.value?.fieldPropertyOverrides || {}),
  )
} else {
  triggerOnChange = inject('triggerOnChange', () => {})
  triggerButton = inject('triggerButton', () => {})
  parentDoc = inject('parentDoc')
}

// For grid rows: inject overrides provided by GridCardsPhone
const injectedOverrides = inject(
  'fieldPropertyOverrides',
  computed(() => ({})),
)
const injectedParentFieldname = inject('parentFieldname', '')

/**
 * Resolve field property overrides.
 * For grid row fields, uses dot notation (parentfield.childfield)
 * with per-row support (parentfield.childfield:rowName).
 * For normal fields, reads directly from formDocument.
 */
function getFieldOverrides(fieldname) {
  if (isGridRow) {
    const ov = injectedOverrides.value || {}
    const pf = injectedParentFieldname
    if (!pf) return undefined

    const colKey = `${pf}.${fieldname}`
    const rowName = data.value?.name
    const rowKey = rowName ? `${colKey}:${rowName}` : null

    const colOv = ov[colKey]
    const rowOv = rowKey ? ov[rowKey] : null

    if (!colOv && !rowOv) return undefined
    return { ...(colOv || {}), ...(rowOv || {}) }
  }
  return formDocument.value?.fieldPropertyOverrides?.[fieldname]
}

const field = computed(() => {
  let field = { ...props.field }

  // ── Script property overrides ──
  const overrides = getFieldOverrides(field.fieldname)
  if (overrides) {
    Object.assign(field, overrides)
  }

  // ── Country-driven state dropdown (e.g. India Compliance installed) ──
  field = applyStateFieldOptions(
    field,
    data.value,
    doctype,
    window.state_options,
  )

  if (field.fieldtype == 'Select' && typeof field.options === 'string') {
    field.options = field.options.split('\n').map((option) => {
      return { label: __(option), value: option }
    })

    if (field.options[0].value !== '' && !field.reqd) {
      field.options.unshift({ label: '', value: '' })
    }

    if (doctype === 'CRM Task' && field.fieldname === 'priority') {
      field.options = field.options.map((option) => ({
        ...option,
        label: option.value ? option.label : __('No priority'),
        icon: () => h(TaskPriorityIcon, { priority: option.value }),
      }))
    }
  }

  const linkFilterContext = { doc: data.value, parent: parentDoc?.value }

  if (field.fieldtype === 'Link' && field.options === 'User') {
    field.fieldtype = 'User'
    field.link_filters = JSON.stringify({
      name: ['in', users.data.crmUsers?.map((user) => user.name)],
      ignore_user_type: 1,
      ...(parseLinkFilters(field.link_filters, linkFilterContext) || {}),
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

  field = applyContactOrganizationGrouping(field, data.value, doctype)

  const read_only_via_depends_on = evaluateDependsOnValue(
    field.read_only_depends_on,
    data.value,
  )

  // Script overrides for read_only take priority over depends_on; a record
  // the page locked (see useRecordLocks) wins over both
  const scriptReadOnly = overrides?.read_only
  const effectiveReadOnly =
    isLockedByPage(field.fieldname) ||
    (scriptReadOnly !== undefined
      ? scriptReadOnly
      : field.read_only ||
        (field.read_only_depends_on && read_only_via_depends_on))

  // Script overrides for depends_on visibility
  const scriptHidden = overrides?.hidden
  const displayViaDependsOn = evaluateDependsOnValue(
    field.depends_on,
    data.value,
  )

  let _field = {
    ...field,
    filters: parseLinkFilters(field.link_filters, linkFilterContext),
    placeholder: field.placeholder || field.label,
    display_via_depends_on: displayViaDependsOn,
    mandatory_via_depends_on: evaluateDependsOnValue(
      field.mandatory_depends_on,
      data.value,
    ),
    read_only: effectiveReadOnly,
    // separate from read_only because isFieldVisible hides empty read-only fields
    disabled: Boolean(
      effectiveReadOnly || isFetchedFromLink(field, data.value),
    ),
  }

  _field.visible = isFieldVisible(_field, scriptHidden)
  return _field
})

const hasOptionIcons = computed(() =>
  field.value.options?.some?.((option) => option.icon),
)

function isLockedByPage(fieldname) {
  if (isGridRow) return Boolean(gridReadOnly?.value)
  return Boolean(formDocument.value?.lockedFields?.has(fieldname))
}

function isFieldVisible(field, scriptHidden) {
  if (preview.value) return true

  // Script override for hidden wins over everything
  if (scriptHidden !== undefined) return !scriptHidden

  let readOnlyField =
    field.read_only || field.fieldtype === 'Read Only' ? true : false

  let hideEmptyReadOnlyField =
    isNull(data.value[field.fieldname]) &&
    Number(window.sysdefaults?.hide_empty_read_only_fields ?? 1)

  let showReadOnlyField = readOnlyField && !hideEmptyReadOnlyField

  return (
    (field.fieldtype == 'Check' || showReadOnlyField || !readOnlyField) &&
    (!field.depends_on || field.display_via_depends_on) &&
    !field.hidden
  )
}

const resolvedHtml = computed(() => {
  if (field.value.fieldtype !== 'HTML') return ''
  const injected = formDocument.value?.fieldHtmlMap?.[field.value.fieldname]
  if (injected !== undefined) return injected
  return interpolateTemplate(field.value.options || '', data.value)
})

const getPlaceholder = (field) => {
  if (field.placeholder) {
    return __(field.placeholder)
  }
  if (['Select', 'Link'].includes(field.fieldtype)) {
    return __('Select {0}', [__(field.label)])
  } else {
    return __('Enter {0}', [__(field.label)])
  }
}

const getOptions = (options) => {
  if (Array.isArray(options)) {
    return options
  } else if (typeof options === 'string') {
    return options.split('\n').map((option) => {
      return { label: __(option), value: option }
    })
  } else {
    return []
  }
}

const getAutocompleteOptions = (field) => {
  const options = getOptions(field.options)
  return [
    ...options,
    {
      type: 'custom',
      key: '__custom_value',
      label: __('Use custom value'),
      slots: {
        label: ({ query }) => __('Use "{0}"', [query.trim()]),
      },
      condition: ({ query }) => {
        const q = (query || '').trim()
        if (!q) return false
        return !options.some((opt) => {
          const isObject = opt !== null && typeof opt === 'object'
          const value = isObject ? opt.value : opt
          const label = isObject ? opt.label : opt
          return String(value ?? '') === q || String(label ?? '') === q
        })
      },
      onClick: ({ query }) => {
        data.value[field.fieldname] = query.trim()
        fieldChange(query.trim(), field)
      },
    },
  ]
}

function isExternalUrl(value) {
  return typeof value === 'string' && /^https?:\/\//i.test(value.trim())
}

function openExternalUrl(value) {
  window.open(value.trim(), '_blank', 'noopener,noreferrer')
}

async function handleButtonClick(field) {
  if (typeof field.click === 'function') {
    return await field.click(data.value)
  } else {
    return await triggerButton(field.fieldname)
  }
}

async function fieldChange(value, df) {
  value = Array.isArray(value)
    ? value
    : typeof value === 'object' && value !== null && 'value' in value
      ? value.value
      : value

  if (isGridRow) {
    await triggerOnChange(df.fieldname, value, data.value)
  } else {
    await triggerOnChange(df.fieldname, value)
  }
}
</script>
<style scoped>
:deep(.form-control.prefix select) {
  padding-left: 2rem;
}
</style>
